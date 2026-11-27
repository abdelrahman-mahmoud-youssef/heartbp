import { eq } from 'drizzle-orm';
import { Platform } from 'react-native';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakeNotifications } from '../../../../test/fakes/expo-notifications';
import type { Db } from '@/core/db/db';

import { MISSED_DOSE_WINDOW_MINUTES } from '../domain/medication';
import { validateMedication, type MedicationDraft } from '../domain/medication-input';
import { EVERY_DAY, weekdayMask } from '../domain/weekdays';
import { DoseEventsRepository } from './dose-events-repository';
import { MedicationsRepository } from './medications-repository';
import { ReminderNotifications } from './reminder-notifications';
import { ReminderScheduler } from './reminder-scheduler';
import { doseEvents } from './tables';

const text = () => ({
  title: 'Time for your medicine',
  body: 'Open HeartBP to see what to take.',
  channelName: 'Medication reminders',
  channelDescription: 'Reminders at each dose time',
});

let clock: Date;
let ids: number;

async function setup(maxPending = 200) {
  const db: Db = await createMigratedDb();
  const now = () => clock;
  const newId = () => `id-${String(++ids).padStart(4, '0')}`;
  const medications = new MedicationsRepository(db, newId, now);
  const doses = new DoseEventsRepository(db, newId, now);
  const scheduler = new ReminderScheduler(
    medications,
    doses,
    new ReminderNotifications(text),
    now,
    maxPending,
  );
  return { db, medications, doses, scheduler };
}

function valid(change: Partial<MedicationDraft> = {}) {
  const result = validateMedication({
    name: 'Amlodipine',
    doseText: '1 tablet 5 mg',
    instructions: '',
    times: ['08:00'],
    weekdays: EVERY_DAY,
    startDate: '2026-04-20',
    endDate: null,
    ...change,
  });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

function scheduledFor(db: Db, medicationId: string): string[] {
  return db
    .select({ id: doseEvents.id })
    .from(doseEvents)
    .where(eq(doseEvents.medicationId, medicationId))
    .all()
    .map((row) => row.id)
    .filter((id) => fakeNotifications.scheduled.has(id))
    .sort();
}

beforeEach(() => {
  fakeNotifications.reset();
  clock = new Date(2026, 3, 20, 6, 0);
  ids = 0;
});

test('schedules one reminder per dose over the horizon, with generic text and the dose id', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid({ times: ['08:00', '20:00'] }));

  await scheduler.sync();

  expect(fakeNotifications.scheduled.size).toBe(14 * 2);
  const first = [...fakeNotifications.scheduled.values()].sort(
    (a, b) => a.trigger.date.getTime() - b.trigger.date.getTime(),
  )[0];
  expect(first.content.title).toBe('Time for your medicine');
  expect(JSON.stringify(first.content)).not.toMatch(/Amlodipine|5 mg/);
  expect(first.content.data).toEqual({ doseEventId: first.identifier, delivery: 'alarmClock' });
  expect(first.trigger).toMatchObject({ type: 'date', channelId: 'medication-reminders' });
  expect(first.trigger.date.getHours()).toBe(8);
});

test('the rolling window keeps only the soonest reminders up to the platform cap', async () => {
  const { medications, doses, scheduler } = await setup(60);
  medications.create(valid({ times: ['08:00', '14:00', '20:00'] }));
  medications.create(valid({ name: 'Bisoprolol', times: ['09:00', '21:00'] }));

  await scheduler.sync();

  expect(fakeNotifications.scheduled.size).toBe(60);
  const soonest = doses.upcoming(60).map((d) => d.id);
  expect([...fakeNotifications.scheduled.keys()].sort()).toEqual([...soonest].sort());
});

test('the window is refilled on the next run as time moves on', async () => {
  const { medications, scheduler } = await setup(10);
  medications.create(valid({ times: ['08:00', '20:00'] }));
  await scheduler.sync();
  const before = new Set(fakeNotifications.scheduled.keys());

  clock = new Date(2026, 3, 22, 21, 0);
  await scheduler.sync();

  expect(fakeNotifications.scheduled.size).toBe(10);
  const dates = [...fakeNotifications.scheduled.values()].map((n) => n.trigger.date.getTime());
  expect(Math.min(...dates)).toBeGreaterThan(clock.getTime());
  expect([...fakeNotifications.scheduled.keys()].some((id) => !before.has(id))).toBe(true);
});

test('weekday schedules and end dates limit the reminders', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid({ weekdays: weekdayMask([1]), endDate: '2026-04-28' }));

  await scheduler.sync();

  const dates = [...fakeNotifications.scheduled.values()].map((n) => n.trigger.date);
  expect(dates.map((d) => d.getDay())).toEqual([1, 1]);
  expect(dates.map((d) => d.getDate()).sort()).toEqual([20, 27]);
});

test('a reminder across the DST change still fires at 08:00 local', async () => {
  clock = new Date(2026, 3, 22, 6, 0);
  const { medications, scheduler } = await setup();
  medications.create(valid({ endDate: '2026-04-25' }));

  await scheduler.sync();

  const dates = [...fakeNotifications.scheduled.values()]
    .map((n) => n.trigger.date)
    .sort((a, b) => a.getTime() - b.getTime());
  expect(dates.map((d) => d.getHours())).toEqual([8, 8, 8, 8]);
  expect(dates[2].getTime() - dates[1].getTime()).toBe(23 * 3_600_000);
});

test('editing one medication cancels and reschedules only its own reminders', async () => {
  const { db, medications, scheduler } = await setup();
  const a = medications.create(valid({ name: 'A', times: ['08:00'] }));
  const b = medications.create(valid({ name: 'B', times: ['09:00'] }));
  await scheduler.sync();
  const bBefore = scheduledFor(db, b);
  fakeNotifications.calls.scheduled = [];
  fakeNotifications.calls.cancelled = [];

  medications.update(a, valid({ name: 'A', times: ['10:00'] }));
  await scheduler.sync();

  const touched = [...fakeNotifications.calls.scheduled, ...fakeNotifications.calls.cancelled];
  expect(touched.length).toBeGreaterThan(0);
  expect(touched.every((id) => !bBefore.includes(id))).toBe(true);
  expect(scheduledFor(db, b)).toEqual(bBefore);
  expect(
    [...fakeNotifications.scheduled.values()]
      .filter((n) => scheduledFor(db, a).includes(n.identifier))
      .every((n) => n.trigger.date.getHours() === 10),
  ).toBe(true);
});

test('stopping a medication cancels exactly its reminders', async () => {
  const { db, medications, scheduler } = await setup();
  const a = medications.create(valid({ name: 'A' }));
  const b = medications.create(valid({ name: 'B', times: ['09:00'] }));
  await scheduler.sync();
  const aBefore = scheduledFor(db, a);
  const bBefore = scheduledFor(db, b);
  fakeNotifications.calls.cancelled = [];

  medications.stop(b);
  await scheduler.sync();

  expect(fakeNotifications.calls.cancelled.sort()).toEqual([...bBefore].sort());
  expect(scheduledFor(db, a)).toEqual(aBefore);
  expect(scheduledFor(db, b)).toEqual([]);
});

test('a dose marked taken keeps its identity when the medication is edited', async () => {
  clock = new Date(2026, 3, 20, 7, 0);
  const { medications, doses, scheduler } = await setup();
  const id = medications.create(valid({ times: ['08:00'] }));
  await scheduler.sync();
  clock = new Date(2026, 3, 20, 8, 5);
  const [dose] = doses.todayQuery('2026-04-20').all();
  expect(doses.mark(dose.id, 'taken')).toBe(true);

  medications.update(id, valid({ name: 'Amlodipine 5', times: ['08:00', '20:00'] }));
  await scheduler.sync();

  const today = doses.todayQuery('2026-04-20').all();
  expect(today.map((d) => [d.scheduledLocal, d.status])).toEqual([
    ['2026-04-20T08:00', 'taken'],
    ['2026-04-20T20:00', 'pending'],
  ]);
  expect(fakeNotifications.scheduled.has(dose.id)).toBe(false);
});

test('a pending dose becomes missed once its window passes, and cannot then be marked taken', async () => {
  clock = new Date(2026, 3, 20, 7, 0);
  const { medications, doses, scheduler } = await setup();
  medications.create(valid());
  await scheduler.sync();
  const [dose] = doses.todayQuery('2026-04-20').all();

  clock = new Date(2026, 3, 20, 8, MISSED_DOSE_WINDOW_MINUTES);
  await scheduler.sync();

  expect(doses.todayQuery('2026-04-20').all()[0].status).toBe('missed');
  expect(doses.mark(dose.id, 'taken')).toBe(false);
});

test('without notification permission, doses are still recorded but nothing is scheduled', async () => {
  fakeNotifications.permission = 'denied';
  const { medications, doses, scheduler } = await setup();
  medications.create(valid());

  await scheduler.sync();

  expect(doses.upcoming(100).length).toBe(14);
  expect(fakeNotifications.scheduled.size).toBe(0);
});

test.each([
  [true, 'alarmClock'],
  [false, 'bestEffort'],
] as const)(
  'on Android, exact alarms allowed=%s schedules with %s delivery',
  async (exact, delivery) => {
    jest.replaceProperty(Platform, 'OS', 'android');
    fakeNotifications.exactAlarm = exact;
    const { medications, scheduler } = await setup();
    medications.create(valid());

    await scheduler.sync();

    const deliveries = new Set(
      [...fakeNotifications.scheduled.values()].map((n) => n.trigger.delivery),
    );
    expect(deliveries).toEqual(new Set([delivery]));
    expect(fakeNotifications.channels.get('medication-reminders')?.name).toBe(
      'Medication reminders',
    );
  },
);

test('overlapping runs never schedule a dose twice', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid({ times: ['08:00', '20:00'] }));

  await Promise.all([scheduler.sync(), scheduler.sync(), scheduler.sync()]);

  expect(fakeNotifications.calls.scheduled.length).toBe(
    new Set(fakeNotifications.calls.scheduled).size,
  );
  expect(fakeNotifications.scheduled.size).toBe(28);
});

test('granting exact alarms later moves already scheduled reminders to alarm-clock delivery', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const { medications, scheduler } = await setup();
  medications.create(valid());
  fakeNotifications.exactAlarm = false;
  await scheduler.sync();
  const before = [...fakeNotifications.scheduled.values()];
  expect(before.every((n) => n.trigger.delivery === 'bestEffort')).toBe(true);

  fakeNotifications.exactAlarm = true;
  await scheduler.sync();

  const after = [...fakeNotifications.scheduled.values()];
  expect(after).toHaveLength(before.length);
  expect(after.every((n) => n.trigger.delivery === 'alarmClock')).toBe(true);
});
