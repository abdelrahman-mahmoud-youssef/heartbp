import migrations from '../../../drizzle/migrations';
import { createMigratedDb, createTestDb } from '../../../test/create-test-db';
import { migrationsApplied } from './migrations-applied';

test('a database with every migration applied is ready', async () => {
  const db = await createMigratedDb();

  expect(migrationsApplied(db, migrations.journal)).toBe(true);
});

test('a database the app has not migrated yet is not ready', () => {
  const { db } = createTestDb();

  expect(migrationsApplied(db, migrations.journal)).toBe(false);
});

test('a database missing a newer migration is not ready', async () => {
  const db = await createMigratedDb();
  const newer = { entries: [...migrations.journal.entries, { when: Date.UTC(2100, 0, 1) }] };

  expect(migrationsApplied(db, newer)).toBe(false);
});
