import { eq } from 'drizzle-orm';
import type { SQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';

import type { Tx } from '@/core/db/outbox';

import type { ServerRow, SyncEntity } from './sync-engine';
import { instant, integer, nullableInstant, object, wireInstant, type WireObject } from './wire';

type SyncedColumns = { createdAt: Date; updatedAt: Date; deletedAt: Date | null; version: number };

export const syncedWire = (row: SyncedColumns) => ({
  created_at: wireInstant(row.createdAt),
  updated_at: wireInstant(row.updatedAt),
  deleted_at: wireInstant(row.deletedAt),
  version: row.version,
});

export const decodeSynced = (o: WireObject, path: string): SyncedColumns => ({
  createdAt: instant(o, 'created_at', path),
  updatedAt: instant(o, 'updated_at', path),
  deletedAt: nullableInstant(o, 'deleted_at', path),
  version: integer(o, 'version', path),
});

type KeyedTable = SQLiteTable & { id: SQLiteColumn; version: SQLiteColumn };

// The common case: a row keyed by its own ID, and a server copy that replaces the local one.
export function upsertEntity<Row extends { id: string; version: number }>(spec: {
  name: string;
  table: KeyedTable;
  toWire: (row: Row) => WireObject;
  fromWire: (o: WireObject, path: string) => Row;
}): SyncEntity {
  const table = spec.table;
  return {
    name: spec.name,
    wireRow(tx, id) {
      const row = tx.select().from(table).where(eq(table.id, id)).get() as Row | undefined;
      return row == null ? undefined : spec.toWire(row);
    },
    setVersion(tx, id, version) {
      tx.update(table).set({ version }).where(eq(table.id, id)).run();
    },
    decode(value, path): ServerRow {
      const row = spec.fromWire(object(value, path), path);
      return {
        id: row.id,
        version: row.version,
        store(tx: Tx) {
          tx.insert(table).values(row).onConflictDoUpdate({ target: table.id, set: row }).run();
        },
      };
    },
  };
}
