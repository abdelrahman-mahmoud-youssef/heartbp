import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// The conversation stays on this device only: it is never synced or sent to the server as stored data.
export const assistantMessages = sqliteTable(
  'assistant_messages',
  {
    id: text('id').primaryKey(),
    role: text('role', { enum: ['user', 'assistant'] }).notNull(),
    kind: text('kind', { enum: ['text', 'deferral', 'emergency', 'error'] }).notNull(),
    text: text('text').notNull(),
    redFlags: text('red_flags', { mode: 'json' }).$type<string[]>().notNull(),
    actions: text('actions', { mode: 'json' }).$type<unknown[]>().notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('assistant_messages_created_at_idx').on(t.createdAt)],
);
