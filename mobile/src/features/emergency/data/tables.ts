import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const emergencyContacts = sqliteTable(
  'emergency_contacts',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    phoneE164: text('phone_e164').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
    deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
    version: integer('version').notNull().default(0),
  },
  (t) => [index('emergency_contacts_created_at_idx').on(t.createdAt)],
);
