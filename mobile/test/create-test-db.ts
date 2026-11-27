import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';

import type { Db } from '@/core/db/db';
import * as schema from '@/core/db/schema';

import migrations from '../drizzle/migrations';

export function createTestDb() {
  const sqlite = new Database(':memory:');
  return { sqlite, db: drizzle(sqlite, { schema }) };
}

// Runs the app's own migration bundle through the same migrator the app uses.
export async function createMigratedDb(): Promise<Db> {
  const { db } = createTestDb();
  await migrate(db as never, migrations);
  return db;
}
