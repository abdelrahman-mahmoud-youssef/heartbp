import { and, desc, eq, isNull, sql } from 'drizzle-orm';

import { recordAudit } from '@/core/audit/audit-events';
import type { Db } from '@/core/db/db';
import { deviceTimeZone } from '@/core/device-time-zone';
import { enqueue } from '@/core/db/outbox';

import type { ValidReading } from '../domain/reading-input';
import type { ValidTargets } from '../domain/target-input';
import { READING, TARGET } from './entities';
import { bpReadings, bpTargets } from './tables';

export class ReadingsRepository {
  constructor(
    private readonly db: Db,
    private readonly newId: () => string,
    private readonly now: () => Date,
    private readonly timeZone: () => string = deviceTimeZone,
  ) {}

  // A reading in the severe range raises an alert, recorded in the same transaction (§8).
  record(input: ValidReading, { severe }: { severe: boolean }): string {
    const id = this.newId();
    const now = this.now();
    this.db.transaction((tx) => {
      tx.insert(bpReadings)
        .values({
          id,
          ...input,
          timeZone: this.timeZone(),
          source: 'manual',
          createdAt: now,
          updatedAt: now,
        })
        .run();
      enqueue(tx, READING, id, 0);
      if (severe) recordAudit(tx, { id: this.newId(), kind: 'alert_raised', refId: id, at: now });
    });
    return id;
  }

  listQuery() {
    return this.db
      .select()
      .from(bpReadings)
      .where(isNull(bpReadings.deletedAt))
      .orderBy(desc(bpReadings.measuredAt));
  }

  get(id: string) {
    return this.db.select().from(bpReadings).where(eq(bpReadings.id, id)).get();
  }
}

export class TargetsRepository {
  constructor(
    private readonly db: Db,
    private readonly newId: () => string,
    private readonly now: () => Date,
  ) {}

  // A doctor-set row wins over the patient's own (heartbp-clinical-safety §1).
  currentQuery() {
    return this.db
      .select()
      .from(bpTargets)
      .where(isNull(bpTargets.deletedAt))
      .orderBy(
        sql`CASE WHEN ${bpTargets.setBy} = 'doctor' THEN 0 ELSE 1 END`,
        desc(bpTargets.effectiveFrom),
      )
      .limit(1);
  }

  set(input: ValidTargets): void {
    const now = this.now();
    this.db.transaction((tx) => {
      const own = tx
        .select()
        .from(bpTargets)
        .where(and(isNull(bpTargets.deletedAt), eq(bpTargets.setBy, 'patient')))
        .orderBy(desc(bpTargets.effectiveFrom))
        .get();
      let id: string;
      if (own == null) {
        id = this.newId();
        tx.insert(bpTargets)
          .values({
            id,
            ...input,
            setBy: 'patient',
            effectiveFrom: now,
            createdAt: now,
            updatedAt: now,
          })
          .run();
        enqueue(tx, TARGET, id, 0);
      } else {
        id = own.id;
        tx.update(bpTargets)
          .set({ ...input, effectiveFrom: now, updatedAt: now })
          .where(eq(bpTargets.id, id))
          .run();
        enqueue(tx, TARGET, id, own.version);
      }
      recordAudit(tx, { id: this.newId(), kind: 'target_changed', refId: id, at: now });
    });
  }

  // Only the patient's own targets can be cleared; a doctor-set row stays.
  clear(): void {
    const now = this.now();
    this.db.transaction((tx) => {
      const own = tx
        .select()
        .from(bpTargets)
        .where(and(isNull(bpTargets.deletedAt), eq(bpTargets.setBy, 'patient')))
        .all();
      for (const row of own) {
        tx.update(bpTargets)
          .set({ deletedAt: now, updatedAt: now })
          .where(eq(bpTargets.id, row.id))
          .run();
        enqueue(tx, TARGET, row.id, row.version);
        recordAudit(tx, { id: this.newId(), kind: 'target_changed', refId: row.id, at: now });
      }
    });
  }
}
