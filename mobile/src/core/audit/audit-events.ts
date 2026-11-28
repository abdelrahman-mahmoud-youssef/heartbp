import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

import type { Tx } from '@/core/db/outbox';
import { enqueue } from '@/core/db/outbox';
import { ApiFormatError } from '@/core/network/api-client';
import { upsertEntity } from '@/core/network/sync-entity';
import {
  instant,
  integer as wireInteger,
  nullableString,
  string,
  wireInstant,
} from '@/core/network/wire';

export const AUDIT_EVENT = 'audit_event';

export const auditKinds = [
  'alert_raised',
  'alert_delivered',
  'emergency_started',
  'contact_notified',
  'call_launched',
  'emergency_ended',
  'target_changed',
] as const;
export type AuditKind = (typeof auditKinds)[number];

// Append-only (heartbp-clinical-safety §8): the kind and the ID it refers to, never a value.
export const auditEvents = sqliteTable(
  'audit_events',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: auditKinds }).notNull(),
    refId: text('ref_id'),
    actor: text('actor').notNull(),
    occurredAt: integer('occurred_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    version: integer('version').notNull().default(0),
  },
  (t) => [
    index('audit_events_kind_idx').on(t.kind),
    check(
      'audit_events_kind_ck',
      sql`${t.kind} IN ('alert_raised', 'alert_delivered', 'emergency_started', 'contact_notified', 'call_launched', 'emergency_ended', 'target_changed')`,
    ),
  ],
);

export function recordAudit(
  tx: Tx,
  event: { id: string; kind: AuditKind; refId: string | null; at: Date },
): void {
  tx.insert(auditEvents)
    .values({
      id: event.id,
      kind: event.kind,
      refId: event.refId,
      actor: 'patient',
      occurredAt: event.at,
      createdAt: event.at,
    })
    .run();
  enqueue(tx, AUDIT_EVENT, event.id, 0);
}

export const auditSyncEntity = upsertEntity<typeof auditEvents.$inferSelect>({
  name: AUDIT_EVENT,
  table: auditEvents,
  toWire: (row) => ({
    id: row.id,
    kind: row.kind,
    ref_id: row.refId,
    actor: row.actor,
    occurred_at: wireInstant(row.occurredAt),
    created_at: wireInstant(row.createdAt),
    version: row.version,
  }),
  fromWire: (o, path) => {
    const kind = string(o, 'kind', path);
    if (!(auditKinds as readonly string[]).includes(kind)) throw new ApiFormatError(path);
    return {
      id: string(o, 'id', path),
      kind: kind as AuditKind,
      refId: nullableString(o, 'ref_id', path),
      actor: string(o, 'actor', path),
      occurredAt: instant(o, 'occurred_at', path),
      createdAt: instant(o, 'created_at', path),
      version: wireInteger(o, 'version', path),
    };
  },
});
