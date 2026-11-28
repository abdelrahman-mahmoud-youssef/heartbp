import { sql } from 'drizzle-orm';

import type { Db } from './db';

type Journal = { entries: readonly { when: number }[] };

// Drizzle's migrator records each applied migration with its journal time in this table.
export function migrationsApplied(db: Db, journal: Journal): boolean {
  const table = db.get<{ present: number } | undefined>(
    sql`SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'`,
  );
  if (table == null) return false;
  const latest = db.get<{ appliedAt: number | null }>(
    sql`SELECT max(created_at) AS appliedAt FROM __drizzle_migrations`,
  );
  return (
    latest.appliedAt != null && journal.entries.every((entry) => entry.when <= latest.appliedAt!)
  );
}
