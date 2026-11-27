import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const syncOutbox = sqliteTable(
  'sync_outbox',
  {
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    entity: text('entity').notNull(),
    entityId: text('entity_id').notNull(),
    baseVersion: integer('base_version').notNull(),
    failedCode: text('failed_code'),
  },
  (t) => [index('sync_outbox_entity_id_idx').on(t.entityId)],
);

export const syncCursor = sqliteTable('sync_cursor', {
  id: integer('id').primaryKey(),
  cursor: integer('cursor').notNull(),
});
