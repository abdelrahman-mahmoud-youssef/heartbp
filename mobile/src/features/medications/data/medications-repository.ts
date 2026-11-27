import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';

import type { Db } from '@/core/db/db';
import { enqueue } from '@/core/db/outbox';

import type { Medication, Schedule } from '../domain/medication';
import type { ValidMedication } from '../domain/medication-input';
import { MEDICATION, SCHEDULE } from './entities';
import { medications, medicationSchedules } from './tables';

export type MedicationWithSchedules = Medication & { schedules: Schedule[] };

export class MedicationsRepository {
  constructor(
    private readonly db: Db,
    private readonly newId: () => string,
    private readonly now: () => Date,
  ) {}

  create(input: ValidMedication): string {
    const id = this.newId();
    const now = this.now();
    this.db.transaction((tx) => {
      tx.insert(medications)
        .values({ id, ...fields(input), active: true, createdAt: now, updatedAt: now })
        .run();
      enqueue(tx, MEDICATION, id, 0);
      for (const time of input.times) {
        const scheduleId = this.newId();
        tx.insert(medicationSchedules)
          .values({
            id: scheduleId,
            medicationId: id,
            timeOfDay: time,
            weekdays: input.weekdays,
            createdAt: now,
            updatedAt: now,
          })
          .run();
        enqueue(tx, SCHEDULE, scheduleId, 0);
      }
    });
    return id;
  }

  // Times that survive an edit keep their schedule row, so their dose history stays attached.
  update(id: string, input: ValidMedication): void {
    const now = this.now();
    this.db.transaction((tx) => {
      const medication = tx.select().from(medications).where(eq(medications.id, id)).get();
      if (medication == null) return;
      tx.update(medications)
        .set({ ...fields(input), updatedAt: now })
        .where(eq(medications.id, id))
        .run();
      enqueue(tx, MEDICATION, id, medication.version);

      const existing = tx
        .select()
        .from(medicationSchedules)
        .where(and(eq(medicationSchedules.medicationId, id), isNull(medicationSchedules.deletedAt)))
        .all();
      const kept = new Set<string>();
      for (const row of existing) {
        if (input.times.includes(row.timeOfDay)) {
          kept.add(row.timeOfDay);
          if (row.weekdays === input.weekdays) continue;
          tx.update(medicationSchedules)
            .set({ weekdays: input.weekdays, updatedAt: now })
            .where(eq(medicationSchedules.id, row.id))
            .run();
        } else {
          tx.update(medicationSchedules)
            .set({ deletedAt: now, updatedAt: now })
            .where(eq(medicationSchedules.id, row.id))
            .run();
        }
        enqueue(tx, SCHEDULE, row.id, row.version);
      }
      for (const time of input.times.filter((t) => !kept.has(t))) {
        const scheduleId = this.newId();
        tx.insert(medicationSchedules)
          .values({
            id: scheduleId,
            medicationId: id,
            timeOfDay: time,
            weekdays: input.weekdays,
            createdAt: now,
            updatedAt: now,
          })
          .run();
        enqueue(tx, SCHEDULE, scheduleId, 0);
      }
    });
  }

  stop(id: string): void {
    this.db.transaction((tx) => {
      const medication = tx.select().from(medications).where(eq(medications.id, id)).get();
      if (medication == null) return;
      tx.update(medications)
        .set({ active: false, updatedAt: this.now() })
        .where(eq(medications.id, id))
        .run();
      enqueue(tx, MEDICATION, id, medication.version);
    });
  }

  get(id: string): MedicationWithSchedules | undefined {
    const medication = this.db
      .select()
      .from(medications)
      .where(and(eq(medications.id, id), isNull(medications.deletedAt)))
      .get();
    if (medication == null) return undefined;
    return { ...toMedication(medication), schedules: this.schedulesOf([id]).get(id) ?? [] };
  }

  listQuery() {
    return this.db
      .select()
      .from(medications)
      .where(isNull(medications.deletedAt))
      .orderBy(desc(medications.active), asc(medications.name));
  }

  activeWithSchedules(): MedicationWithSchedules[] {
    const rows = this.db
      .select()
      .from(medications)
      .where(and(eq(medications.active, true), isNull(medications.deletedAt)))
      .all();
    const schedules = this.schedulesOf(rows.map((r) => r.id));
    return rows.map((row) => ({ ...toMedication(row), schedules: schedules.get(row.id) ?? [] }));
  }

  schedulesQuery() {
    return this.db
      .select()
      .from(medicationSchedules)
      .where(isNull(medicationSchedules.deletedAt))
      .orderBy(asc(medicationSchedules.timeOfDay));
  }

  private schedulesOf(medicationIds: string[]): Map<string, Schedule[]> {
    const byMedication = new Map<string, Schedule[]>();
    if (medicationIds.length === 0) return byMedication;
    const rows = this.db
      .select()
      .from(medicationSchedules)
      .where(
        and(
          inArray(medicationSchedules.medicationId, medicationIds),
          isNull(medicationSchedules.deletedAt),
        ),
      )
      .orderBy(asc(medicationSchedules.timeOfDay))
      .all();
    for (const row of rows) {
      const list = byMedication.get(row.medicationId) ?? [];
      list.push({
        id: row.id,
        timeOfDay: row.timeOfDay,
        weekdays: row.weekdays,
        createdAt: row.createdAt,
      });
      byMedication.set(row.medicationId, list);
    }
    return byMedication;
  }
}

function fields(input: ValidMedication) {
  return {
    name: input.name,
    doseText: input.doseText,
    instructions: input.instructions,
    startDate: input.startDate,
    endDate: input.endDate,
  };
}

function toMedication(row: typeof medications.$inferSelect): Medication {
  return {
    id: row.id,
    name: row.name,
    doseText: row.doseText,
    instructions: row.instructions,
    startDate: row.startDate,
    endDate: row.endDate,
    active: row.active,
  };
}
