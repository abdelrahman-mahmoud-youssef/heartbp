import { migrate } from 'drizzle-orm/expo-sqlite/migrator';

import migrations from '../../../drizzle/migrations';
import { createTestDb } from '../../../test/create-test-db';

test('the app migration bundle runs through the expo-sqlite migrator', async () => {
  const { sqlite, db } = createTestDb();

  // The expo migrator needs only the sync SQLite dialect and session, which this driver also has.
  await migrate(db as never, migrations);

  const tables = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all() as { name: string }[];
  expect(tables.map((t) => t.name)).toEqual([
    '__drizzle_migrations',
    'assistant_messages',
    'audit_events',
    'bp_readings',
    'bp_targets',
    'dose_events',
    'emergency_contacts',
    'medication_schedules',
    'medications',
    'sqlite_sequence',
    'sync_cursor',
    'sync_outbox',
  ]);
});
