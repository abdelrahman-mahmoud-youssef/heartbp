import { and, asc, eq, gt, isNotNull, lte } from 'drizzle-orm';

import type { Db } from '@/core/db/db';
import type { Tx } from '@/core/db/outbox';
import { syncCursor, syncOutbox } from '@/core/db/sync-tables';

import { ApiFailure, ApiFormatError, NetworkError } from './api-client';
import type { SessionManager } from './session';
import { SessionEndedError } from './session';
import { boolean, integer, object, string, type WireObject } from './wire';

const PUSH_PATH = '/v1/sync/push';
const PULL_PATH = '/v1/sync/pull';
const MAX_PUSH = 500;
const FIRST_RETRY_MS = 5_000;
const MAX_RETRY_MS = 5 * 60_000;

export type ServerRow = {
  id: string;
  version: number;
  store(tx: Tx, context: { replaces?: string; hasLocalChanges: (id: string) => boolean }): void;
};

export interface SyncEntity {
  readonly name: string;
  wireRow(tx: Tx, id: string): WireObject | undefined;
  setVersion(tx: Tx, id: string, version: number): void;
  decode(row: unknown, path: string): ServerRow;
}

export type SyncPhase = 'idle' | 'syncing' | 'offline' | 'error';

export type SyncState = {
  phase: SyncPhase;
  lastSyncedAt: Date | null;
  pending: number;
  failed: number;
};

type PushResult = { entity: string; id: string; status: string; code?: string; row?: unknown };
type PullPage = {
  changes: { entity: string; row: unknown }[];
  nextCursor: number;
  hasMore: boolean;
};
type Batch = { entity: string; id: string; baseVersion: number; maxSeq: number }[];

export class SyncEngine {
  private readonly entities: Map<string, SyncEntity>;
  private running: Promise<void> | null = null;
  private rerun = false;
  private failures = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;
  private state: SyncState = { phase: 'idle', lastSyncedAt: null, pending: 0, failed: 0 };
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly db: Db,
    private readonly api: Pick<SessionManager, 'request'>,
    entities: readonly SyncEntity[],
    private readonly options: { now: () => Date; afterPull: () => Promise<void> | void },
  ) {
    this.entities = new Map(entities.map((e) => [e.name, e]));
    this.state = { ...this.state, ...this.counts() };
  }

  getState = (): SyncState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  kick(): void {
    void this.run();
  }

  // Two overlapping runs could push the same rows twice or advance the cursor past a page.
  run(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.running != null) {
      this.rerun = true;
      return this.running;
    }
    clearTimeout(this.retryTimer);
    this.running = this.runUntilSettled().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  retryFailed(): void {
    this.db
      .update(syncOutbox)
      .set({ failedCode: null })
      .where(isNotNull(syncOutbox.failedCode))
      .run();
    this.kick();
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.retryTimer);
    this.listeners.clear();
  }

  private async runUntilSettled(): Promise<void> {
    do {
      this.rerun = false;
      await this.runOnce();
    } while (this.rerun && !this.disposed);
  }

  private async runOnce(): Promise<void> {
    this.update({ phase: 'syncing' });
    try {
      await this.push();
      await this.pull();
      this.failures = 0;
      this.update({ phase: 'idle', lastSyncedAt: this.options.now(), ...this.counts() });
      if (this.disposed) return;
      await this.options.afterPull();
      const counts = this.counts();
      this.update(counts);
      if (counts.pending > 0) this.rerun = true;
    } catch (error) {
      if (this.disposed || error instanceof SessionEndedError) return;
      this.update({ phase: error instanceof NetworkError ? 'offline' : 'error', ...this.counts() });
      this.scheduleRetry();
    }
  }

  private scheduleRetry(): void {
    this.failures += 1;
    const delay = Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** (this.failures - 1));
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.kick(), delay);
  }

  private async push(): Promise<void> {
    for (;;) {
      const batch = this.nextBatch();
      if (batch.length === 0) return;
      const changes: WireObject[] = [];
      const sent: Batch = [];
      this.db.transaction((tx) => {
        for (const item of batch) {
          const row = this.entity(item.entity).wireRow(tx, item.id);
          if (row == null) {
            tx.delete(syncOutbox)
              .where(and(eq(syncOutbox.entityId, item.id), lte(syncOutbox.seq, item.maxSeq)))
              .run();
            continue;
          }
          changes.push({ entity: item.entity, base_version: item.baseVersion, row });
          sent.push(item);
        }
      });
      if (sent.length === 0) continue;

      let results: PushResult[];
      try {
        results = await this.api.request('POST', PUSH_PATH, decodePushResults, {
          body: { changes },
        });
      } catch (error) {
        if (!isPermanentRejection(error)) throw error;
        const named = namedChanges(error, sent.length);
        this.markFailed(named.size > 0 ? sent.filter((_, i) => named.has(i)) : sent, error.code);
        if (named.size > 0 && named.size < sent.length) continue;
        return;
      }
      this.applyResults(sent, results);
      if (batch.length < MAX_PUSH) return;
    }
  }

  // Later edits of a row wait behind its earliest entry, so they are sent as one change.
  private nextBatch(): Batch {
    const entries = this.db.select().from(syncOutbox).orderBy(asc(syncOutbox.seq)).all();
    const blocked = new Set(entries.filter((e) => e.failedCode != null).map((e) => e.entityId));
    const byId = new Map<string, Batch[number]>();
    for (const e of entries) {
      if (blocked.has(e.entityId)) continue;
      const item = byId.get(e.entityId);
      if (item != null) item.maxSeq = e.seq;
      else if (byId.size < MAX_PUSH) {
        byId.set(e.entityId, {
          entity: e.entity,
          id: e.entityId,
          baseVersion: e.baseVersion,
          maxSeq: e.seq,
        });
      }
    }
    return [...byId.values()];
  }

  private applyResults(sent: Batch, results: PushResult[]): void {
    const byId = new Map(sent.map((item) => [item.id, item]));
    this.db.transaction((tx) => {
      for (const result of results) {
        const item = byId.get(result.id);
        if (item == null) continue;
        const sentEntries = and(eq(syncOutbox.entityId, item.id), lte(syncOutbox.seq, item.maxSeq));
        if (result.status === 'rejected') {
          tx.update(syncOutbox)
            .set({ failedCode: result.code ?? 'rejected' })
            .where(sentEntries)
            .run();
          continue;
        }
        const entity = this.entity(item.entity);
        const server = entity.decode(result.row, PUSH_PATH);
        const newer = tx
          .select({ seq: syncOutbox.seq })
          .from(syncOutbox)
          .where(and(eq(syncOutbox.entityId, item.id), gt(syncOutbox.seq, item.maxSeq)))
          .all();
        if (result.status === 'applied' && newer.length > 0) {
          entity.setVersion(tx, item.id, server.version);
          tx.update(syncOutbox)
            .set({ baseVersion: server.version })
            .where(eq(syncOutbox.entityId, item.id))
            .run();
          tx.delete(syncOutbox).where(sentEntries).run();
          continue;
        }
        server.store(tx, { replaces: item.id, hasLocalChanges: () => false });
        tx.delete(syncOutbox).where(eq(syncOutbox.entityId, item.id)).run();
      }
    });
  }

  private markFailed(sent: Batch, code: string): void {
    this.db.transaction((tx) => {
      for (const item of sent) {
        tx.update(syncOutbox)
          .set({ failedCode: code })
          .where(and(eq(syncOutbox.entityId, item.id), lte(syncOutbox.seq, item.maxSeq)))
          .run();
      }
    });
  }

  private async pull(): Promise<void> {
    for (;;) {
      const since = this.db.select().from(syncCursor).get()?.cursor ?? 0;
      const page = await this.api.request('GET', `${PULL_PATH}?since=${since}`, decodePullPage);
      this.db.transaction((tx) => {
        const queued = new Set(
          tx
            .select({ id: syncOutbox.entityId })
            .from(syncOutbox)
            .all()
            .map((r) => r.id),
        );
        for (const change of page.changes) {
          const entity = this.entities.get(change.entity);
          if (entity == null) continue;
          const server = entity.decode(change.row, PULL_PATH);
          if (queued.has(server.id)) continue;
          server.store(tx, { hasLocalChanges: (id) => queued.has(id) });
        }
        tx.insert(syncCursor)
          .values({ id: 1, cursor: page.nextCursor })
          .onConflictDoUpdate({ target: syncCursor.id, set: { cursor: page.nextCursor } })
          .run();
      });
      if (!page.hasMore) return;
    }
  }

  private entity(name: string): SyncEntity {
    const entity = this.entities.get(name);
    if (entity == null) throw new ApiFormatError(PUSH_PATH);
    return entity;
  }

  private counts(): Pick<SyncState, 'pending' | 'failed'> {
    const rows = this.db
      .select({ id: syncOutbox.entityId, failed: syncOutbox.failedCode })
      .from(syncOutbox)
      .all();
    const failed = new Set(rows.filter((r) => r.failed != null).map((r) => r.id));
    const pending = new Set(rows.filter((r) => !failed.has(r.id)).map((r) => r.id));
    return { pending: pending.size, failed: failed.size };
  }

  private update(change: Partial<SyncState>): void {
    if (this.disposed) return;
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  refreshCounts(): void {
    this.update(this.counts());
  }
}

function isPermanentRejection(error: unknown): error is ApiFailure {
  return (
    error instanceof ApiFailure &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 401 &&
    error.status !== 408 &&
    error.status !== 429
  );
}

// The decoder names rejected rows as changes[i].<field>; any other key means the whole batch.
function namedChanges(error: ApiFailure, count: number): Set<number> {
  const indexes = new Set<number>();
  for (const key of Object.keys(error.fields)) {
    const match = /^changes\[(\d+)\]/.exec(key);
    if (match == null) return new Set();
    const index = Number(match[1]);
    if (index < count) indexes.add(index);
  }
  return indexes;
}

function decodePushResults(body: unknown): PushResult[] {
  const results = object(body, PUSH_PATH).results;
  if (!Array.isArray(results)) throw new ApiFormatError(PUSH_PATH);
  return results.map((value) => {
    const r = object(value, PUSH_PATH);
    return {
      entity: string(r, 'entity', PUSH_PATH),
      id: string(r, 'id', PUSH_PATH),
      status: string(r, 'status', PUSH_PATH),
      code: typeof r.code === 'string' ? r.code : undefined,
      row: r.row,
    };
  });
}

function decodePullPage(body: unknown): PullPage {
  const page = object(body, PULL_PATH);
  if (!Array.isArray(page.changes)) throw new ApiFormatError(PULL_PATH);
  return {
    changes: page.changes.map((value) => {
      const change = object(value, PULL_PATH);
      return { entity: string(change, 'entity', PULL_PATH), row: change.row };
    }),
    nextCursor: integer(page, 'next_cursor', PULL_PATH),
    hasMore: boolean(page, 'has_more', PULL_PATH),
  };
}
