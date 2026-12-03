import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseAsync } from 'expo-sqlite';

import type { AppDatabase } from './open-database';
import * as schema from './schema';

export type { AppDatabase } from './open-database';

// The browser keeps no patient data at rest: the copy lives in memory and is pulled again on each visit.
export async function openAppDatabase(): Promise<{ db: AppDatabase; reset: boolean }> {
  // The web worker loads SQLite asynchronously; the synchronous API works only once it has.
  const sqlite = await openDatabaseAsync(':memory:', { enableChangeListener: true });
  return { db: drizzle(sqlite, { schema }), reset: false };
}

export async function deleteAppDatabase(): Promise<void> {}
