import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  lte,
  ne,
  or,
} from 'drizzle-orm';

import type { Db } from '@/core/db/db';
import { enqueue } from '@/core/db/outbox';

import type { LocalDate } from '../domain/local-time';
import { MISSED_DOSE_WINDOW_MINUTES } from '../domain/medication';
import type { Occurrence } from '../domain/occurrences';
import { DOSE_EVENT } from './entities';
import { doseEvents, medications } from './tables';

const withMedication = {
  id: doseEvents.id,
  medicationId: doseEvents.medicationId,
  scheduledLocal: doseEvents.scheduledLocal,
  scheduledAt: doseEvents.scheduledAt,
  status: doseEvents.status,
  actedAt: doseEvents.actedAt,
  name: medications.name,
  doseText: medications.doseText,
  instructions: medications.instructions,
};

export class DoseEventsRepository {
  constructor(
    private readonly db: Db,
    private readonly newId: () => string,
    private readonly now: () => Date,
  ) {}

  todayQuery(date: LocalDate) {
    return this.db
      .select(withMedication)
      .from(doseEvents)
      .innerJoin(medications, eq(medications.id, doseEvents.medicationId))
      .where(and(like(doseEvents.scheduledLocal, `${date}T%`), isNull(doseEvents.deletedAt)))
      .orderBy(asc(doseEvents.scheduledLocal), asc(medications.name));
  }

  historyQuery(from: LocalDate, before: Date) {
    return this.db
      .select(withMedication)
      .from(doseEvents)
      .innerJoin(medications, eq(medications.id, doseEvents.medicationId))
      .where(
        and(
          gte(doseEvents.scheduledLocal, `${from}T00:00`),
          lt(doseEvents.scheduledAt, before),
          isNull(doseEvents.deletedAt),
        ),
      )
      .orderBy(desc(doseEvents.scheduledLocal), asc(medications.name));
  }

  actedSlots(from: LocalDate): Set<string> {
    const rows = this.db
      .select({ medicationId: doseEvents.medicationId, scheduledLocal: doseEvents.scheduledLocal })
      .from(doseEvents)
      .where(
        and(
          gte(doseEvents.scheduledLocal, `${from}T00:00`),
          or(ne(doseEvents.status, 'pending'), isNotNull(doseEvents.deletedAt)),
        ),
      )
      .all();
    return new Set(rows.map((r) => `${r.medicationId}|${r.scheduledLocal}`));
  }

  slotQuery(medicationId: string, scheduledLocal: string) {
    return this.db
      .select(withMedication)
      .from(doseEvents)
      .innerJoin(medications, eq(medications.id, doseEvents.medicationId))
      .where(
        and(
          eq(doseEvents.medicationId, medicationId),
          eq(doseEvents.scheduledLocal, scheduledLocal),
          isNull(doseEvents.deletedAt),
        ),
      );
  }

  // Only a dose still within its window can be marked; a missed dose is never turned into taken here.
  mark(id: string, status: 'taken' | 'skipped'): boolean {
    const now = this.now();
    return this.db.transaction((tx) => {
      const row = tx
        .select({ version: doseEvents.version })
        .from(doseEvents)
        .where(
          and(
            eq(doseEvents.id, id),
            eq(doseEvents.status, 'pending'),
            isNull(doseEvents.deletedAt),
            gt(doseEvents.scheduledAt, missedBefore(now)),
          ),
        )
        .get();
      if (row == null) return false;
      tx.update(doseEvents)
        .set({ status, actedAt: now, updatedAt: now })
        .where(eq(doseEvents.id, id))
        .run();
      enqueue(tx, DOSE_EVENT, id, row.version);
      return true;
    });
  }

  // Pending rows are a projection, rebuilt each run and never pushed; acted-on and missed rows are facts.
  project(desired: readonly Occurrence[], from: LocalDate): void {
    const now = this.now();
    this.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(doseEvents)
        .where(gte(doseEvents.scheduledLocal, `${from}T00:00`))
        .all();
      const byKey = new Map(existing.map((row) => [key(row), row]));
      const wanted = new Set<string>();

      for (const occurrence of desired) {
        const k = key(occurrence);
        if (wanted.has(k)) continue;
        wanted.add(k);
        const row = byKey.get(k);
        if (row == null) {
          tx.insert(doseEvents)
            .values({
              id: this.newId(),
              medicationId: occurrence.medicationId,
              scheduleId: occurrence.scheduleId,
              scheduledLocal: occurrence.scheduledLocal,
              scheduledAt: occurrence.scheduledAt,
              status: 'pending',
              createdAt: now,
              updatedAt: now,
            })
            .run();
        } else if (
          row.status === 'pending' &&
          row.deletedAt == null &&
          (row.scheduledAt.getTime() !== occurrence.scheduledAt.getTime() ||
            row.scheduleId !== occurrence.scheduleId)
        ) {
          tx.update(doseEvents)
            .set({
              scheduledAt: occurrence.scheduledAt,
              scheduleId: occurrence.scheduleId,
              updatedAt: now,
            })
            .where(eq(doseEvents.id, row.id))
            .run();
        }
      }

      const stale = existing
        .filter((row) => row.status === 'pending' && row.version === 0 && !wanted.has(key(row)))
        .map((row) => row.id);
      if (stale.length > 0) {
        tx.delete(doseEvents).where(inArray(doseEvents.id, stale)).run();
      }

      const missed = tx
        .select({ id: doseEvents.id, version: doseEvents.version })
        .from(doseEvents)
        .where(
          and(
            eq(doseEvents.status, 'pending'),
            isNull(doseEvents.deletedAt),
            lte(doseEvents.scheduledAt, missedBefore(now)),
          ),
        )
        .all();
      for (const dose of missed) {
        tx.update(doseEvents)
          .set({ status: 'missed', updatedAt: now })
          .where(eq(doseEvents.id, dose.id))
          .run();
        enqueue(tx, DOSE_EVENT, dose.id, dose.version);
      }
    });
  }
}

function key(row: { medicationId: string; scheduledLocal: string }): string {
  return `${row.medicationId}|${row.scheduledLocal}`;
}

function missedBefore(now: Date): Date {
  return new Date(now.getTime() - MISSED_DOSE_WINDOW_MINUTES * 60_000);
}
