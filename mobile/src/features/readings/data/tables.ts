import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

import { arms, positions, readingSources } from '../domain/reading';

const synced = {
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
  version: integer('version').notNull().default(0),
};

export const bpReadings = sqliteTable(
  'bp_readings',
  {
    id: text('id').primaryKey(),
    systolicMmhg: integer('systolic_mmhg').notNull(),
    diastolicMmhg: integer('diastolic_mmhg').notNull(),
    pulseBpm: integer('pulse_bpm'),
    measuredAt: integer('measured_at', { mode: 'timestamp_ms' }).notNull(),
    timeZone: text('time_zone').notNull(),
    arm: text('arm', { enum: arms }),
    position: text('position', { enum: positions }),
    source: text('source', { enum: readingSources }).notNull(),
    note: text('note'),
    ...synced,
  },
  (t) => [
    index('bp_readings_measured_at_idx').on(t.measuredAt),
    check('bp_readings_order_ck', sql`${t.systolicMmhg} > ${t.diastolicMmhg}`),
  ],
);

export const bpTargets = sqliteTable(
  'bp_targets',
  {
    id: text('id').primaryKey(),
    systolicUpperMmhg: integer('systolic_upper_mmhg').notNull(),
    systolicLowerMmhg: integer('systolic_lower_mmhg'),
    diastolicUpperMmhg: integer('diastolic_upper_mmhg').notNull(),
    diastolicLowerMmhg: integer('diastolic_lower_mmhg'),
    pulseLowerBpm: integer('pulse_lower_bpm'),
    pulseUpperBpm: integer('pulse_upper_bpm'),
    setBy: text('set_by', { enum: ['patient', 'doctor'] }).notNull(),
    effectiveFrom: integer('effective_from', { mode: 'timestamp_ms' }).notNull(),
    ...synced,
  },
  (t) => [index('bp_targets_effective_from_idx').on(t.effectiveFrom)],
);
