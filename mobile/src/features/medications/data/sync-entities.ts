import { and, eq, ne } from 'drizzle-orm';

import type { Tx } from '@/core/db/outbox';
import { ApiFormatError } from '@/core/network/api-client';
import type { ServerRow, SyncEntity } from '@/core/network/sync-engine';
import {
  boolean,
  instant,
  integer,
  nullableInstant,
  nullableString,
  object,
  string,
  wireInstant,
  type WireObject,
} from '@/core/network/wire';

import { doseStatuses, type DoseStatus } from '../domain/medication';
import { DOSE_EVENT, MEDICATION, SCHEDULE } from './entities';
import { doseEvents, medications, medicationSchedules } from './tables';

const synced = (row: {
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  version: number;
}) => ({
  created_at: wireInstant(row.createdAt),
  updated_at: wireInstant(row.updatedAt),
  deleted_at: wireInstant(row.deletedAt),
  version: row.version,
});

const decodeSynced = (o: WireObject, path: string) => ({
  createdAt: instant(o, 'created_at', path),
  updatedAt: instant(o, 'updated_at', path),
  deletedAt: nullableInstant(o, 'deleted_at', path),
  version: integer(o, 'version', path),
});

const medicationEntity: SyncEntity = {
  name: MEDICATION,
  wireRow(tx, id) {
    const row = tx.select().from(medications).where(eq(medications.id, id)).get();
    if (row == null) return undefined;
    return {
      id: row.id,
      name: row.name,
      dose_text: row.doseText,
      instructions: row.instructions,
      start_date: row.startDate,
      end_date: row.endDate,
      active: row.active,
      ...synced(row),
    };
  },
  setVersion(tx, id, version) {
    tx.update(medications).set({ version }).where(eq(medications.id, id)).run();
  },
  decode(value, path): ServerRow {
    const o = object(value, path);
    const row = {
      id: string(o, 'id', path),
      name: string(o, 'name', path),
      doseText: string(o, 'dose_text', path),
      instructions: nullableString(o, 'instructions', path),
      startDate: string(o, 'start_date', path),
      endDate: nullableString(o, 'end_date', path),
      active: boolean(o, 'active', path),
      ...decodeSynced(o, path),
    };
    return {
      id: row.id,
      version: row.version,
      store(tx, { replaces }) {
        if (replaces != null && replaces !== row.id) {
          tx.delete(medications).where(eq(medications.id, replaces)).run();
        }
        tx.insert(medications)
          .values(row)
          .onConflictDoUpdate({ target: medications.id, set: row })
          .run();
      },
    };
  },
};

const scheduleEntity: SyncEntity = {
  name: SCHEDULE,
  wireRow(tx, id) {
    const row = tx.select().from(medicationSchedules).where(eq(medicationSchedules.id, id)).get();
    if (row == null) return undefined;
    return {
      id: row.id,
      medication_id: row.medicationId,
      time_of_day: row.timeOfDay,
      weekdays: row.weekdays,
      ...synced(row),
    };
  },
  setVersion(tx, id, version) {
    tx.update(medicationSchedules).set({ version }).where(eq(medicationSchedules.id, id)).run();
  },
  decode(value, path): ServerRow {
    const o = object(value, path);
    const row = {
      id: string(o, 'id', path),
      medicationId: string(o, 'medication_id', path),
      timeOfDay: string(o, 'time_of_day', path),
      weekdays: integer(o, 'weekdays', path),
      ...decodeSynced(o, path),
    };
    return {
      id: row.id,
      version: row.version,
      store(tx) {
        tx.insert(medicationSchedules)
          .values(row)
          .onConflictDoUpdate({ target: medicationSchedules.id, set: row })
          .run();
      },
    };
  },
};

const doseEventEntity: SyncEntity = {
  name: DOSE_EVENT,
  wireRow(tx, id) {
    const row = tx.select().from(doseEvents).where(eq(doseEvents.id, id)).get();
    if (row == null) return undefined;
    return {
      id: row.id,
      medication_id: row.medicationId,
      schedule_id: row.scheduleId,
      scheduled_local: row.scheduledLocal,
      scheduled_at: wireInstant(row.scheduledAt),
      status: row.status,
      acted_at: wireInstant(row.actedAt),
      ...synced(row),
    };
  },
  setVersion(tx, id, version) {
    tx.update(doseEvents).set({ version }).where(eq(doseEvents.id, id)).run();
  },
  decode(value, path): ServerRow {
    const o = object(value, path);
    const status = string(o, 'status', path);
    if (!doseStatuses.includes(status as DoseStatus)) throw new ApiFormatError(path);
    const row = {
      id: string(o, 'id', path),
      medicationId: string(o, 'medication_id', path),
      scheduleId: string(o, 'schedule_id', path),
      scheduledLocal: string(o, 'scheduled_local', path),
      scheduledAt: instant(o, 'scheduled_at', path),
      status: status as DoseStatus,
      actedAt: nullableInstant(o, 'acted_at', path),
      ...decodeSynced(o, path),
    };
    return {
      id: row.id,
      version: row.version,
      store(tx: Tx, { replaces, hasLocalChanges }) {
        if (replaces != null && replaces !== row.id) {
          tx.delete(doseEvents).where(eq(doseEvents.id, replaces)).run();
        }
        const sameSlot = tx
          .select({ id: doseEvents.id })
          .from(doseEvents)
          .where(
            and(
              eq(doseEvents.medicationId, row.medicationId),
              eq(doseEvents.scheduledLocal, row.scheduledLocal),
              ne(doseEvents.id, row.id),
            ),
          )
          .get();
        if (sameSlot != null) {
          if (hasLocalChanges(sameSlot.id)) return;
          tx.delete(doseEvents).where(eq(doseEvents.id, sameSlot.id)).run();
        }
        tx.insert(doseEvents)
          .values(row)
          .onConflictDoUpdate({ target: doseEvents.id, set: row })
          .run();
      },
    };
  },
};

export const medicationSyncEntities: readonly SyncEntity[] = [
  medicationEntity,
  scheduleEntity,
  doseEventEntity,
];
