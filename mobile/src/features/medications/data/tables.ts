import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

import { doseStatuses } from '../domain/medication';

// No foreign keys: pulled rows arrive in change order, so a child can precede its parent.
const synced = {
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
  version: integer('version').notNull().default(0),
};

export const medications = sqliteTable('medications', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  doseText: text('dose_text').notNull(),
  instructions: text('instructions'),
  startDate: text('start_date').notNull(),
  endDate: text('end_date'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  ...synced,
});

export const medicationSchedules = sqliteTable(
  'medication_schedules',
  {
    id: text('id').primaryKey(),
    medicationId: text('medication_id').notNull(),
    timeOfDay: text('time_of_day').notNull(),
    weekdays: integer('weekdays').notNull(),
    ...synced,
  },
  (t) => [
    index('medication_schedules_medication_idx').on(t.medicationId),
    check('medication_schedules_weekdays_ck', sql`${t.weekdays} BETWEEN 1 AND 127`),
  ],
);

export const doseEvents = sqliteTable(
  'dose_events',
  {
    id: text('id').primaryKey(),
    medicationId: text('medication_id').notNull(),
    scheduleId: text('schedule_id').notNull(),
    scheduledLocal: text('scheduled_local').notNull(),
    scheduledAt: integer('scheduled_at', { mode: 'timestamp_ms' }).notNull(),
    status: text('status', { enum: doseStatuses }).notNull().default('pending'),
    actedAt: integer('acted_at', { mode: 'timestamp_ms' }),
    ...synced,
  },
  (t) => [
    uniqueIndex('dose_events_medication_local_uq').on(t.medicationId, t.scheduledLocal),
    index('dose_events_scheduled_at_idx').on(t.scheduledAt),
    index('dose_events_status_idx').on(t.status),
    check('dose_events_status_ck', sql`${t.status} IN ('pending', 'taken', 'skipped', 'missed')`),
  ],
);
