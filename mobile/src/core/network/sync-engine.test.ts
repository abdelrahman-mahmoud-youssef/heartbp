import { eq } from 'drizzle-orm';

import type { Db } from '@/core/db/db';
import { syncCursor, syncOutbox } from '@/core/db/sync-tables';
import { DoseEventsRepository } from '@/features/medications/data/dose-events-repository';
import { MedicationsRepository } from '@/features/medications/data/medications-repository';
import { medicationSyncEntities } from '@/features/medications/data/sync-entities';
import { doseEvents, medications, medicationSchedules } from '@/features/medications/data/tables';
import { validateMedication } from '@/features/medications/domain/medication-input';
import { EVERY_DAY } from '@/features/medications/domain/weekdays';

import { createMigratedDb } from '../../../test/create-test-db';
import { apiError, fakeServer, json, type Call } from '../../../test/fakes/fake-server';
import { MemoryAccountStore, registered } from '../../../test/fakes/memory-account-store';
import { SessionManager, type SessionTokens } from './session';
import { SyncEngine } from './sync-engine';

const tokens: SessionTokens = {
  patientId: 'patient-1',
  accessToken: 'access-1',
  accessExpiresAt: '2026-11-27T10:15:00Z',
  refreshToken: 'refresh-1',
  refreshExpiresAt: '2026-12-27T10:00:00Z',
};

const clock = new Date('2026-11-27T08:00:00Z');
let ids = 0;
const engines: SyncEngine[] = [];

async function setup(
  handle: (call: Call) => Response | Promise<Response>,
  store: MemoryAccountStore = registered(tokens),
) {
  const db: Db = await createMigratedDb();
  const { api, calls } = fakeServer(handle);
  const session = new SessionManager(api, store);
  await session.load();
  const afterPull = jest.fn();
  const engine = new SyncEngine(db, session, medicationSyncEntities, {
    now: () => clock,
    afterPull,
  });
  engines.push(engine);
  const newId = () => `0193a1b2-0000-7000-8000-${String(++ids).padStart(12, '0')}`;
  const repo = new MedicationsRepository(db, newId, () => clock);
  const doses = new DoseEventsRepository(db, newId, () => clock);
  return { db, engine, calls, afterPull, repo, doses, newId };
}

function draft(change: Partial<Parameters<typeof validateMedication>[0]> = {}) {
  const result = validateMedication({
    name: 'Amlodipine',
    doseText: '1 tablet 5 mg',
    instructions: '',
    times: ['08:00'],
    weekdays: EVERY_DAY,
    startDate: '2026-11-27',
    endDate: null,
    ...change,
  });
  if (!result.ok) throw new Error('invalid draft');
  return result.value;
}

const emptyPull = () => json(200, { changes: [], next_cursor: 0, has_more: false });

// Echoes each pushed row back as the server's stored copy at version base + 1.
function acceptAll(call: Call) {
  if (call.path !== '/v1/sync/push') return emptyPull();
  return json(200, {
    results: call.body.changes.map((c: any) => ({
      entity: c.entity,
      id: c.row.id,
      status: 'applied',
      row: { ...c.row, version: c.base_version + 1 },
    })),
  });
}

function serverMedication(id: string, change: Record<string, unknown> = {}) {
  return {
    id,
    name: 'Amlodipine',
    dose_text: '1 tablet 5 mg',
    instructions: null,
    start_date: '2026-11-27',
    end_date: null,
    active: true,
    created_at: '2026-11-27T08:00:00.000Z',
    updated_at: '2026-11-27T08:00:01.000Z',
    deleted_at: null,
    version: 1,
    ...change,
  };
}

beforeEach(() => {
  ids = 0;
});

afterEach(() => {
  engines.splice(0).forEach((engine) => engine.dispose());
});

test('pushes new rows in order with base version 0, stores the versions and clears the outbox', async () => {
  const { db, engine, calls, afterPull, repo } = await setup(acceptAll);
  const id = repo.create(draft({ doseText: '  ½ قرص\n' }));

  await engine.run();

  const push = calls.find((c) => c.path === '/v1/sync/push');
  expect(push?.auth).toBe('Bearer access-1');
  expect(push?.body.changes).toEqual([
    {
      entity: 'medication',
      base_version: 0,
      row: {
        id,
        name: 'Amlodipine',
        dose_text: '  ½ قرص\n',
        instructions: null,
        start_date: '2026-11-27',
        end_date: null,
        active: true,
        created_at: '2026-11-27T08:00:00.000Z',
        updated_at: '2026-11-27T08:00:00.000Z',
        deleted_at: null,
        version: 0,
      },
    },
    {
      entity: 'medication_schedule',
      base_version: 0,
      row: expect.objectContaining({ medication_id: id, time_of_day: '08:00', weekdays: 127 }),
    },
  ]);
  expect(db.select().from(medications).get()?.version).toBe(1);
  expect(db.select().from(medicationSchedules).get()?.version).toBe(1);
  expect(db.select().from(syncOutbox).all()).toEqual([]);
  expect(calls.map((c) => c.path)).toEqual(['/v1/sync/push', '/v1/sync/pull?since=0']);
  expect(afterPull).toHaveBeenCalledTimes(1);
  expect(engine.getState()).toMatchObject({ phase: 'idle', pending: 0, failed: 0 });
});

test('an edit sends the version it was based on, and a conflict replaces the local row', async () => {
  let medicationId = '';
  const { db, engine, calls, repo } = await setup((call) => {
    if (call.path !== '/v1/sync/push') return emptyPull();
    return json(200, {
      results: [
        {
          entity: 'medication',
          id: medicationId,
          status: 'conflict',
          row: serverMedication(medicationId, { instructions: 'after food', version: 3 }),
        },
      ],
    });
  });
  medicationId = repo.create(draft());
  db.update(medications).set({ version: 2 }).run();
  db.delete(syncOutbox).run();
  repo.update(medicationId, draft({ instructions: 'before food' }));

  await engine.run();

  expect(calls[0].body.changes[0]).toMatchObject({ entity: 'medication', base_version: 2 });
  expect(db.select().from(medications).get()).toMatchObject({
    instructions: 'after food',
    version: 3,
  });
  expect(db.select().from(syncOutbox).all()).toEqual([]);
});

test('a dose recorded missed here becomes taken when the server holds taken', async () => {
  let doseId = '';
  const { db, engine, repo, doses } = await setup((call) => {
    if (call.path !== '/v1/sync/push') return emptyPull();
    return json(200, {
      results: call.body.changes.map((c: any) =>
        c.entity === 'dose_event'
          ? {
              entity: c.entity,
              id: c.row.id,
              status: 'conflict',
              row: { ...c.row, status: 'taken', acted_at: '2026-11-27T06:05:00.000Z', version: 2 },
            }
          : { entity: c.entity, id: c.row.id, status: 'applied', row: { ...c.row, version: 1 } },
      ),
    });
  });
  const medicationId = repo.create(draft());
  const schedule = db.select().from(medicationSchedules).get()!;
  doses.project(
    [
      {
        medicationId,
        scheduleId: schedule.id,
        scheduledLocal: '2026-11-27T05:00',
        scheduledAt: new Date('2026-11-27T03:00:00Z'),
      },
    ],
    '2026-11-27',
  );
  const dose = db.select().from(doseEvents).get()!;
  doseId = dose.id;
  expect(dose.status).toBe('missed');

  await engine.run();

  expect(db.select().from(doseEvents).where(eq(doseEvents.id, doseId)).get()).toMatchObject({
    status: 'taken',
    version: 2,
  });
});

test('a dose the server already holds under another ID is adopted under that ID', async () => {
  const { db, engine, repo, doses } = await setup((call) => {
    if (call.path !== '/v1/sync/push') return emptyPull();
    return json(200, {
      results: call.body.changes.map((c: any) =>
        c.entity === 'dose_event'
          ? {
              entity: c.entity,
              id: c.row.id,
              status: 'conflict',
              row: { ...c.row, id: 'server-dose', version: 4 },
            }
          : { entity: c.entity, id: c.row.id, status: 'applied', row: { ...c.row, version: 1 } },
      ),
    });
  });
  const medicationId = repo.create(draft());
  const schedule = db.select().from(medicationSchedules).get()!;
  doses.project(
    [
      {
        medicationId,
        scheduleId: schedule.id,
        scheduledLocal: '2026-11-27T10:00',
        scheduledAt: new Date('2026-11-27T08:00:00Z'),
      },
    ],
    '2026-11-27',
  );
  const local = db.select().from(doseEvents).get()!;
  expect(doses.mark(local.id, 'taken')).toBe(true);

  await engine.run();

  expect(
    db.select({ id: doseEvents.id, version: doseEvents.version }).from(doseEvents).all(),
  ).toEqual([{ id: 'server-dose', version: 4 }]);
});

test('a rejected row is kept, marked and waits; other rows still sync', async () => {
  let rejectedId = '';
  const { db, engine, calls, repo } = await setup((call) => {
    if (call.path !== '/v1/sync/push') return emptyPull();
    return json(200, {
      results: call.body.changes.map((c: any) =>
        c.row.id === rejectedId
          ? { entity: c.entity, id: c.row.id, status: 'rejected', code: 'not_found' }
          : { entity: c.entity, id: c.row.id, status: 'applied', row: { ...c.row, version: 1 } },
      ),
    });
  });
  repo.create(draft());
  rejectedId = db.select().from(medicationSchedules).get()!.id;

  await engine.run();

  expect(db.select().from(syncOutbox).all()).toEqual([
    expect.objectContaining({ entityId: rejectedId, failedCode: 'not_found' }),
  ]);
  expect(engine.getState()).toMatchObject({ pending: 0, failed: 1 });

  repo.create(draft({ name: 'Bisoprolol' }));
  await engine.run();
  const lastPush = calls.filter((c) => c.path === '/v1/sync/push').at(-1)!;
  expect(lastPush.body.changes.map((c: any) => c.row.id)).not.toContain(rejectedId);

  rejectedId = 'none';
  engine.retryFailed();
  await engine.run();
  expect(db.select().from(syncOutbox).all()).toEqual([]);
});

test('a whole batch refused with a 4xx is kept and marked, not dropped', async () => {
  const { db, engine, repo } = await setup((call) =>
    call.path === '/v1/sync/push' ? apiError(422, 'validation_failed') : emptyPull(),
  );
  repo.create(draft());

  await engine.run();

  const outbox = db.select().from(syncOutbox).all();
  expect(outbox).toHaveLength(2);
  expect(outbox.every((e) => e.failedCode === 'validation_failed')).toBe(true);
});

test('an edit made while a push is in flight is pushed again on the new version', async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let medicationId = '';
  const { db, engine, calls, repo } = await setup(async (call) => {
    if (call.path !== '/v1/sync/push') return emptyPull();
    if (calls.filter((c) => c.path === '/v1/sync/push').length === 1) await gate;
    return acceptAll(call);
  });
  medicationId = repo.create(draft());

  const running = engine.run();
  await new Promise((resolve) => setTimeout(resolve, 0));
  repo.update(medicationId, draft({ instructions: 'after food' }));
  release();
  await running;
  await engine.run();

  const pushes = calls.filter((c) => c.path === '/v1/sync/push');
  expect(pushes[1].body.changes).toEqual([
    expect.objectContaining({ entity: 'medication', base_version: 1 }),
  ]);
  expect(db.select().from(medications).get()).toMatchObject({
    instructions: 'after food',
    version: 2,
  });
});

test('pull applies pages and tombstones, stores the cursor, and keeps rows with local changes', async () => {
  const pages: Record<string, unknown> = {};
  const { db, engine, calls, repo } = await setup((call) =>
    call.path === '/v1/sync/push'
      ? json(200, { results: [] })
      : json(200, pages[call.path] ?? { changes: [], next_cursor: 3, has_more: false }),
  );
  const keptId = repo.create(draft({ name: 'Edited here' }));
  db.update(syncOutbox).set({ failedCode: 'not_found' }).run();
  pages['/v1/sync/pull?since=0'] = {
    changes: [
      { entity: 'medication', row: serverMedication('server-med-1') },
      { entity: 'medication', row: serverMedication('server-med-2', { name: 'Losartan' }) },
      { entity: 'medication', row: serverMedication(keptId, { name: 'Server copy' }) },
    ],
    next_cursor: 2,
    has_more: true,
  };
  pages['/v1/sync/pull?since=2'] = {
    changes: [
      {
        entity: 'medication',
        row: serverMedication('server-med-2', {
          name: 'Losartan',
          deleted_at: '2026-11-27T09:00:00.000Z',
          version: 2,
        }),
      },
      { entity: 'reading', row: {} },
    ],
    next_cursor: 3,
    has_more: false,
  };

  await engine.run();

  expect(calls.map((c) => c.path)).toEqual(['/v1/sync/pull?since=0', '/v1/sync/pull?since=2']);
  const rows = db.select().from(medications).all();
  expect(rows.find((r) => r.id === 'server-med-1')).toMatchObject({ version: 1, deletedAt: null });
  expect(rows.find((r) => r.id === 'server-med-2')?.deletedAt).toEqual(
    new Date('2026-11-27T09:00:00.000Z'),
  );
  expect(rows.find((r) => r.id === keptId)?.name).toBe('Edited here');
  expect(db.select().from(syncCursor).get()?.cursor).toBe(3);
});

test('a lost connection keeps the outbox and retries later with backoff', async () => {
  jest.useFakeTimers();
  let online = false;
  const { db, engine, calls, repo } = await setup((call) => {
    if (!online) throw new TypeError('Network request failed');
    return acceptAll(call);
  });
  repo.create(draft());

  await engine.run();
  expect(engine.getState().phase).toBe('offline');
  expect(db.select().from(syncOutbox).all()).toHaveLength(2);

  online = true;
  await jest.advanceTimersByTimeAsync(5_000);
  await engine.run();

  expect(calls.filter((c) => c.path === '/v1/sync/push').length).toBeGreaterThanOrEqual(2);
  expect(db.select().from(syncOutbox).all()).toEqual([]);
  expect(engine.getState().phase).toBe('idle');
  jest.useRealTimers();
});

test('a device first used offline registers when the network returns, then pushes', async () => {
  jest.useFakeTimers();
  let online = false;
  const { db, engine, calls, repo } = await setup((call) => {
    if (!online) throw new TypeError('Network request failed');
    if (call.path === '/v1/auth/device/register') {
      return json(200, {
        patient_id: 'patient-1',
        access_token: 'access-1',
        access_expires_at: '2026-11-27T10:15:00Z',
        refresh_token: 'refresh-1',
        refresh_expires_at: '2026-12-27T10:00:00Z',
      });
    }
    return acceptAll(call);
  }, new MemoryAccountStore());
  repo.create(draft());

  await engine.run();
  expect(engine.getState().phase).toBe('offline');
  expect(db.select().from(syncOutbox).all()).toHaveLength(2);

  online = true;
  await jest.advanceTimersByTimeAsync(5_000);
  await engine.run();

  const firstPush = calls.findIndex((c) => c.path === '/v1/sync/push');
  expect(calls.slice(0, firstPush).map((c) => c.path)).toEqual([
    '/v1/auth/device/register',
    '/v1/auth/device/register',
  ]);
  expect(calls[firstPush].auth).toBe('Bearer access-1');
  expect(db.select().from(syncOutbox).all()).toEqual([]);
  expect(engine.getState().phase).toBe('idle');
  jest.useRealTimers();
});

test('only one run is active at a time; a kick during a run asks for one more', async () => {
  let pulls = 0;
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const { engine } = await setup(async (call) => {
    if (call.path.startsWith('/v1/sync/pull')) {
      pulls += 1;
      if (pulls === 1) await gate;
    }
    return emptyPull();
  });

  const first = engine.run();
  engine.kick();
  engine.kick();
  release();
  await first;

  expect(pulls).toBe(2);
});

test('a 422 naming one change fails only that change; the rest are sent again', async () => {
  let firstPush = true;
  const { db, engine, calls, repo } = await setup((call) => {
    if (call.path !== '/v1/sync/push') return emptyPull();
    if (firstPush) {
      firstPush = false;
      return apiError(422, 'validation_failed', { 'changes[0].row.start_date': 'invalid' });
    }
    return acceptAll(call);
  });
  const badId = repo.create(draft());
  repo.create(draft({ name: 'Bisoprolol' }));

  await engine.run();

  const pushes = calls.filter((c) => c.path === '/v1/sync/push');
  expect(pushes).toHaveLength(2);
  expect(pushes[1].body.changes.map((c: any) => c.row.id)).not.toContain(badId);
  expect(
    db
      .select()
      .from(syncOutbox)
      .all()
      .map((e) => [e.entityId, e.failedCode]),
  ).toEqual([[badId, 'validation_failed']]);
});
