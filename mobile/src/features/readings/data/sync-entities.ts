import { auditSyncEntity } from '@/core/audit/audit-events';
import { ApiFormatError } from '@/core/network/api-client';
import type { SyncEntity } from '@/core/network/sync-engine';
import { decodeSynced, syncedWire, upsertEntity } from '@/core/network/sync-entity';
import {
  instant,
  integer,
  nullableString,
  string,
  wireInstant,
  type WireObject,
} from '@/core/network/wire';

import { arms, positions, readingSources } from '../domain/reading';
import { READING, TARGET } from './entities';
import { bpReadings, bpTargets } from './tables';

const nullableInteger = (o: WireObject, key: string, path: string) =>
  o[key] == null ? null : integer(o, key, path);

function oneOf<T extends string>(
  values: readonly T[],
  value: string | null,
  path: string,
): T | null {
  if (value == null) return null;
  if (!(values as readonly string[]).includes(value)) throw new ApiFormatError(path);
  return value as T;
}

const readingEntity = upsertEntity<typeof bpReadings.$inferSelect>({
  name: READING,
  table: bpReadings,
  toWire: (row) => ({
    id: row.id,
    systolic_mmhg: row.systolicMmhg,
    diastolic_mmhg: row.diastolicMmhg,
    pulse_bpm: row.pulseBpm,
    measured_at: wireInstant(row.measuredAt),
    time_zone: row.timeZone,
    arm: row.arm,
    position: row.position,
    source: row.source,
    note: row.note,
    ...syncedWire(row),
  }),
  fromWire: (o, path) => ({
    id: string(o, 'id', path),
    systolicMmhg: integer(o, 'systolic_mmhg', path),
    diastolicMmhg: integer(o, 'diastolic_mmhg', path),
    pulseBpm: nullableInteger(o, 'pulse_bpm', path),
    measuredAt: instant(o, 'measured_at', path),
    timeZone: string(o, 'time_zone', path),
    arm: oneOf(arms, nullableString(o, 'arm', path), path),
    position: oneOf(positions, nullableString(o, 'position', path), path),
    source: oneOf(readingSources, string(o, 'source', path), path)!,
    note: nullableString(o, 'note', path),
    ...decodeSynced(o, path),
  }),
});

const targetEntity = upsertEntity<typeof bpTargets.$inferSelect>({
  name: TARGET,
  table: bpTargets,
  toWire: (row) => ({
    id: row.id,
    systolic_upper_mmhg: row.systolicUpperMmhg,
    systolic_lower_mmhg: row.systolicLowerMmhg,
    diastolic_upper_mmhg: row.diastolicUpperMmhg,
    diastolic_lower_mmhg: row.diastolicLowerMmhg,
    pulse_lower_bpm: row.pulseLowerBpm,
    pulse_upper_bpm: row.pulseUpperBpm,
    set_by: row.setBy,
    effective_from: wireInstant(row.effectiveFrom),
    ...syncedWire(row),
  }),
  fromWire: (o, path) => ({
    id: string(o, 'id', path),
    systolicUpperMmhg: integer(o, 'systolic_upper_mmhg', path),
    systolicLowerMmhg: nullableInteger(o, 'systolic_lower_mmhg', path),
    diastolicUpperMmhg: integer(o, 'diastolic_upper_mmhg', path),
    diastolicLowerMmhg: nullableInteger(o, 'diastolic_lower_mmhg', path),
    pulseLowerBpm: nullableInteger(o, 'pulse_lower_bpm', path),
    pulseUpperBpm: nullableInteger(o, 'pulse_upper_bpm', path),
    setBy: oneOf(['patient', 'doctor'] as const, string(o, 'set_by', path), path)!,
    effectiveFrom: instant(o, 'effective_from', path),
    ...decodeSynced(o, path),
  }),
});

export const readingSyncEntities: readonly SyncEntity[] = [
  readingEntity,
  targetEntity,
  auditSyncEntity,
];
