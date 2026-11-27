import { asc } from 'drizzle-orm';

import type { Db } from '@/core/db/db';
import { syncOutbox } from '@/core/db/sync-tables';

import { createMigratedDb } from '../../../../test/create-test-db';
import { MISSED_DOSE_WINDOW_MINUTES } from '../domain/medication';
import { validateMedication, type MedicationDraft } from '../domain/medication-input';
import { EVERY_DAY } from '../domain/weekdays';
import { DoseEventsRepository } from './dose-events-repository';
import { MedicationsRepository } from './medications-repository';
import { doseEvents, medications, medicationSchedules } from './tables';

let clock: Date;
let ids: number;

async function setup() {
  const db: Db = await createMigratedDb();
  const newId = () => `id-${String(++ids).padStart(3, '0')}`;
  return {
    db,
    medications: new MedicationsRepository(db, newId, () => clock),
    doses: new DoseEventsRepository(db, newId, () => clock),
  };
}

function valid(change: Partial<MedicationDraft> = {}) {
  const result = validateMedication({
    name: 'Amlodipine',
    doseText: '1 tablet 5 mg',
    instructions: '',
    times: ['08:00', '20:00'],
    weekdays: EVERY_DAY,
    startDate: '2026-11-27',
    endDate: null,
    ...change,
  });
  if (!result.ok) throw new Error('invalid');
  return result.value;
}

const outbox = (db: Db) =>
  db
    .select({ entity: syncOutbox.entity, id: syncOutbox.entityId, base: syncOutbox.baseVersion })
    .from(syncOutbox)
    .orderBy(asc(syncOutbox.seq))
    .all();

beforeEach(() => {
  clock = new Date(2026, 10, 27, 7, 0);
  ids = 0;
});

test('creating a medication queues it before its schedules, all on base version 0', async () => {
  const { db, medications: repo } = await setup();

  const id = repo.create(valid());

  expect(outbox(db)).toEqual([
    { entity: 'medication', id, base: 0 },
    { entity: 'medication_schedule', id: 'id-002', base: 0 },
    { entity: 'medication_schedule', id: 'id-003', base: 0 },
  ]);
});

test('an edit queues the rows it changed, on the versions they were based on', async () => {
  const { db, medications: repo } = await setup();
  const id = repo.create(valid());
  db.update(medications).set({ version: 4 }).run();
  db.update(medicationSchedules).set({ version: 2 }).run();
  db.delete(syncOutbox).run();

  repo.update(id, valid({ times: ['08:00', '21:00'] }));

  expect(outbox(db)).toEqual([
    { entity: 'medication', id, base: 4 },
    { entity: 'medication_schedule', id: 'id-003', base: 2 },
    { entity: 'medication_schedule', id: 'id-004', base: 0 },
  ]);
  const removed = db
    .select()
    .from(medicationSchedules)
    .all()
    .find((s) => s.id === 'id-003');
  expect(removed?.deletedAt).toEqual(clock);
});

test('stopping a medication queues it', async () => {
  const { db, medications: repo } = await setup();
  const id = repo.create(valid());
  db.delete(syncOutbox).run();

  repo.stop(id);

  expect(outbox(db)).toEqual([{ entity: 'medication', id, base: 0 }]);
});

test('projected pending doses are never queued; taken and missed doses are', async () => {
  const { db, medications: repo, doses } = await setup();
  const medicationId = repo.create(valid());
  db.delete(syncOutbox).run();
  const [morning, evening] = db.select().from(medicationSchedules).all();
  const at = (h: number) => new Date(2026, 10, 27, h, 0);

  doses.project(
    [
      {
        medicationId,
        scheduleId: morning.id,
        scheduledLocal: '2026-11-27T04:00',
        scheduledAt: at(4),
      },
      {
        medicationId,
        scheduleId: morning.id,
        scheduledLocal: '2026-11-27T08:00',
        scheduledAt: at(8),
      },
      {
        medicationId,
        scheduleId: evening.id,
        scheduledLocal: '2026-11-27T20:00',
        scheduledAt: at(20),
      },
    ],
    '2026-11-27',
  );
  const byLocal = new Map(
    db
      .select()
      .from(doseEvents)
      .all()
      .map((d) => [d.scheduledLocal, d]),
  );
  expect(byLocal.get('2026-11-27T04:00')?.status).toBe('missed');
  expect(outbox(db)).toEqual([
    { entity: 'dose_event', id: byLocal.get('2026-11-27T04:00')!.id, base: 0 },
  ]);

  expect(doses.mark(byLocal.get('2026-11-27T08:00')!.id, 'taken')).toBe(true);
  expect(outbox(db).at(-1)).toEqual({
    entity: 'dose_event',
    id: byLocal.get('2026-11-27T08:00')!.id,
    base: 0,
  });
});

test('a dose past its window cannot be marked, and nothing is queued', async () => {
  const { db, medications: repo, doses } = await setup();
  const medicationId = repo.create(valid());
  const schedule = db.select().from(medicationSchedules).get()!;
  db.insert(doseEvents)
    .values({
      id: 'late',
      medicationId,
      scheduleId: schedule.id,
      scheduledLocal: '2026-11-27T04:00',
      scheduledAt: new Date(clock.getTime() - (MISSED_DOSE_WINDOW_MINUTES + 1) * 60_000),
      status: 'pending',
      createdAt: clock,
      updatedAt: clock,
    })
    .run();
  db.delete(syncOutbox).run();

  expect(doses.mark('late', 'taken')).toBe(false);
  expect(outbox(db)).toEqual([]);
});

test('two schedules at the same time, as two offline devices can create, project one dose', async () => {
  const { db, medications: repo, doses } = await setup();
  const medicationId = repo.create(valid({ times: ['09:00'] }));
  const [schedule] = db.select().from(medicationSchedules).all();
  db.insert(medicationSchedules)
    .values({ ...schedule, id: 'other-device', version: 1 })
    .run();
  const at = new Date(2026, 10, 27, 9, 0);

  expect(() =>
    doses.project(
      [
        {
          medicationId,
          scheduleId: schedule.id,
          scheduledLocal: '2026-11-27T09:00',
          scheduledAt: at,
        },
        {
          medicationId,
          scheduleId: 'other-device',
          scheduledLocal: '2026-11-27T09:00',
          scheduledAt: at,
        },
      ],
      '2026-11-27',
    ),
  ).not.toThrow();
  expect(db.select().from(doseEvents).all()).toHaveLength(1);
});
