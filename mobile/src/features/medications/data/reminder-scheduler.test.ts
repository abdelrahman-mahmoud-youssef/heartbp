import { Platform } from 'react-native';

import type { Db } from '@/core/db/db';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakeNotifications } from '../../../../test/fakes/expo-notifications';
import { MISSED_DOSE_WINDOW_MINUTES } from '../domain/medication';
import { validateMedication, type MedicationDraft } from '../domain/medication-input';
import { EVERY_DAY, weekdayMask } from '../domain/weekdays';
import { DoseEventsRepository } from './dose-events-repository';
import { MedicationsRepository } from './medications-repository';
import { ReminderNotifications } from './reminder-notifications';
import { afterReminderRebuilds, ReminderScheduler, Turns } from './reminder-scheduler';
import { doseEvents } from './tables';

const text = () => ({
  title: 'Time for your medicine',
  body: 'Open HeartBP to see what to take.',
  channelName: 'Medication reminders',
  channelDescription: 'Reminders at each dose time',
  measureTitle: 'measure title',
  measureBody: 'measure body',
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
    startDate: '2026-04-01',
    endDate: null,
    ...change,
  });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

const scheduled = () => [...fakeNotifications.scheduled.values()];
const triggers = () => scheduled().map((n) => n.trigger);

beforeEach(() => {
  fakeNotifications.reset();
  clock = new Date(2026, 3, 20, 6, 0);
  ids = 0;
});

test('an everyday dose time is one daily trigger at its local hour and minute', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid({ times: ['08:00', '20:30'] }));

  await scheduler.sync();

  expect(triggers()).toEqual([
    {
      type: 'daily',
      hour: 8,
      minute: 0,
      channelId: 'medication-reminders',
      delivery: 'alarmClock',
    },
    {
      type: 'daily',
      hour: 20,
      minute: 30,
      channelId: 'medication-reminders',
      delivery: 'alarmClock',
    },
  ]);
  const first = scheduled()[0];
  expect(first.content.title).toBe('Time for your medicine');
  expect(JSON.stringify(first.content)).not.toMatch(/Amlodipine|tablet|5 mg/);
  expect(first.content.data).toMatchObject({ timeOfDay: '08:00' });
  expect(first.content.data).not.toHaveProperty('scheduledLocal');
  expect(scheduler.getLimit()).toEqual({ needed: 2, limit: 200 });
});

test('a dose on chosen weekdays is one weekly trigger per day, Sunday being 1', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid({ weekdays: weekdayMask([1, 3]) }));

  await scheduler.sync();

  expect(triggers().map((t) => [t.type, t.weekday, t.hour, t.minute])).toEqual([
    ['weekly', 2, 8, 0],
    ['weekly', 4, 8, 0],
  ]);
});

test('an end date inside the window uses one-off dates that stop on the end date', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid({ endDate: '2026-04-23' }));

  await scheduler.sync();

  expect(triggers().every((t) => t.type === 'date')).toBe(true);
  expect(triggers().map((t) => t.date!.getDate())).toEqual([20, 21, 22, 23]);
});

test('a start date still ahead uses one-off dates from that day, never earlier', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid({ startDate: '2026-04-30' }));

  await scheduler.sync();

  const dates = triggers().map((t) => t.date!);
  expect(dates[0]).toEqual(new Date(2026, 3, 30, 8, 0));
  expect(dates.every((d) => d >= new Date(2026, 3, 30))).toBe(true);
});

test('once the start date arrives, one-offs become a single repeating trigger', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid({ startDate: '2026-04-21' }));
  await scheduler.sync();
  expect(triggers().every((t) => t.type === 'date')).toBe(true);

  clock = new Date(2026, 3, 21, 6, 0);
  await scheduler.sync();

  expect(triggers()).toEqual([expect.objectContaining({ type: 'daily', hour: 8, minute: 0 })]);
});

test('across the DST change, repeating triggers keep wall-clock time and one-offs follow local 08:00', async () => {
  clock = new Date(2026, 3, 22, 6, 0);
  const { medications, scheduler } = await setup();
  medications.create(valid());
  medications.create(valid({ name: 'Bisoprolol', times: ['09:00'], endDate: '2026-04-26' }));

  await scheduler.sync();

  expect(triggers().filter((t) => t.type === 'daily')).toEqual([
    expect.objectContaining({ hour: 8, minute: 0 }),
  ]);
  const oneOffs = triggers()
    .filter((t) => t.type === 'date')
    .map((t) => t.date!);
  expect(oneOffs.map((d) => [d.getDate(), d.getHours(), d.getMinutes()])).toEqual([
    [22, 9, 0],
    [23, 9, 0],
    [24, 9, 0],
    [25, 9, 0],
    [26, 9, 0],
  ]);
  expect(oneOffs[0].getTimezoneOffset()).not.toBe(oneOffs[4].getTimezoneOffset());
});

test('over the platform limit, the soonest reminders are kept and the shortfall is reported', async () => {
  const { medications, scheduler } = await setup(60);
  for (let i = 0; i < 10; i++) {
    medications.create(
      valid({
        name: `Med ${i}`,
        times: [`${String(10 + i).padStart(2, '0')}:00`],
        weekdays: weekdayMask([0, 1, 2, 3, 4, 5, 6].filter((d) => d !== 6)),
      }),
    );
  }
  medications.create(valid({ name: 'Extra', times: ['07:00', '21:00'], endDate: '2026-04-24' }));

  await scheduler.sync();

  expect(scheduler.getLimit()).toEqual({ needed: 60 + 10, limit: 60 });
  expect(fakeNotifications.scheduled.size).toBe(60);
  expect(fakeNotifications.scheduled.has('reminder-id-0022-2026-04-20T07:00')).toBe(true);
});

test('editing a time replaces only that medication’s reminder', async () => {
  const { medications, scheduler } = await setup();
  const kept = medications.create(valid({ name: 'Bisoprolol', times: ['09:00'] }));
  const edited = medications.create(valid());
  await scheduler.sync();
  const keptIds = scheduled()
    .filter((n) => n.content.data.medicationId === kept)
    .map((n) => n.identifier);
  fakeNotifications.calls.cancelled = [];
  fakeNotifications.calls.scheduled = [];

  medications.update(edited, valid({ times: ['08:30'] }));
  await scheduler.sync();

  expect(fakeNotifications.calls.cancelled).toHaveLength(1);
  expect(fakeNotifications.calls.scheduled).toHaveLength(1);
  expect(keptIds.every((id) => fakeNotifications.scheduled.has(id))).toBe(true);
  expect(triggers()).toContainEqual(
    expect.objectContaining({ type: 'daily', hour: 8, minute: 30 }),
  );
});

test('stopping a medication cancels exactly its reminders', async () => {
  const { medications, scheduler } = await setup();
  const stopped = medications.create(valid());
  medications.create(valid({ name: 'Bisoprolol', times: ['09:00'] }));
  await scheduler.sync();

  medications.stop(stopped);
  await scheduler.sync();

  expect(scheduled().map((n) => n.content.data.medicationId)).not.toContain(stopped);
  expect(fakeNotifications.scheduled.size).toBe(1);
});

test('a pending dose becomes missed once its window passes, and cannot then be marked taken', async () => {
  const { db, medications, doses, scheduler } = await setup();
  medications.create(valid());
  await scheduler.sync();
  const dose = db
    .select()
    .from(doseEvents)
    .all()
    .find((d) => d.scheduledLocal === '2026-04-20T08:00')!;

  clock = new Date(2026, 3, 20, 8, MISSED_DOSE_WINDOW_MINUTES);
  await scheduler.sync();

  expect(
    db
      .select()
      .from(doseEvents)
      .all()
      .find((d) => d.id === dose.id)?.status,
  ).toBe('missed');
  expect(doses.mark(dose.id, 'taken')).toBe(false);
});

test('without notification permission, doses are still recorded but nothing is scheduled', async () => {
  fakeNotifications.permission = 'denied';
  const { db, medications, scheduler } = await setup();
  medications.create(valid());

  await scheduler.sync();

  expect(fakeNotifications.scheduled.size).toBe(0);
  expect(db.select().from(doseEvents).all().length).toBeGreaterThan(0);
});

test('on Android with exact alarms granted, reminders use alarm-clock delivery', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const { medications, scheduler } = await setup();
  medications.create(valid());

  await scheduler.sync();

  expect(triggers()[0].delivery).toBe('alarmClock');
});

test('granting exact alarms later moves already scheduled reminders to alarm-clock delivery', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const { medications, scheduler } = await setup();
  medications.create(valid({ times: ['08:00', '20:00'] }));
  fakeNotifications.exactAlarm = false;
  await scheduler.sync();
  expect(triggers().every((t) => t.delivery === 'bestEffort')).toBe(true);

  fakeNotifications.exactAlarm = true;
  await scheduler.sync();

  expect(triggers()).toHaveLength(2);
  expect(triggers().every((t) => t.delivery === 'alarmClock')).toBe(true);
});

test('overlapping runs never schedule a reminder twice', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid());

  await Promise.all([scheduler.sync(), scheduler.sync(), scheduler.sync()]);

  expect(fakeNotifications.calls.scheduled).toHaveLength(1);
});

test('a time zone change reschedules repeating reminders, which Android would keep at the old time', async () => {
  let zone = 'Africa/Cairo';
  const db: Db = await createMigratedDb();
  const now = () => clock;
  const newId = () => `id-${String(++ids).padStart(4, '0')}`;
  const medications = new MedicationsRepository(db, newId, now);
  const scheduler = new ReminderScheduler(
    medications,
    new DoseEventsRepository(db, newId, now),
    new ReminderNotifications(text, () => zone),
    now,
    200,
  );
  medications.create(valid());
  await scheduler.sync();
  fakeNotifications.calls.scheduled = [];

  await scheduler.sync();
  expect(fakeNotifications.calls.scheduled).toEqual([]);

  zone = 'Asia/Riyadh';
  await scheduler.sync();
  expect(fakeNotifications.calls.scheduled).toHaveLength(1);
});

test('a language change redoes reminders already scheduled in the old wording', async () => {
  let wording = text();
  const db: Db = await createMigratedDb();
  const now = () => clock;
  const newId = () => `id-${String(++ids).padStart(4, '0')}`;
  const medications = new MedicationsRepository(db, newId, now);
  const scheduler = new ReminderScheduler(
    medications,
    new DoseEventsRepository(db, newId, now),
    new ReminderNotifications(() => wording),
    now,
    200,
  );
  medications.create(valid());
  await scheduler.sync();
  fakeNotifications.calls.scheduled = [];

  wording = { ...text(), title: 'موعد دوائك' };
  await scheduler.sync();

  expect(fakeNotifications.calls.scheduled).toHaveLength(1);
  expect(scheduled()[0].content.title).toBe('موعد دوائك');
});

test('a one-off reminder for a dose already taken is not scheduled', async () => {
  const { db, medications, doses, scheduler } = await setup();
  medications.create(valid({ endDate: '2026-04-23' }));
  await scheduler.sync();
  const dose = db
    .select()
    .from(doseEvents)
    .all()
    .find((d) => d.scheduledLocal === '2026-04-21T08:00')!;
  clock = new Date(2026, 3, 21, 7, 30);
  expect(doses.mark(dose.id, 'taken')).toBe(true);

  await scheduler.sync();

  expect(
    [...fakeNotifications.scheduled.keys()].some((id) => id.endsWith('2026-04-21T08:00')),
  ).toBe(false);
  expect(
    [...fakeNotifications.scheduled.keys()].some((id) => id.endsWith('2026-04-22T08:00')),
  ).toBe(true);
});

test('one reminder the system refuses does not stop the others', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid({ endDate: '2026-04-23' }));
  fakeNotifications.refuse.add('reminder-id-0002-2026-04-20T08:00');

  await expect(scheduler.sync()).resolves.toBeUndefined();

  expect(fakeNotifications.scheduled.size).toBe(3);
});

test('an end date beyond the window keeps a repeating trigger until the window reaches it', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid({ endDate: '2026-05-10' }));

  await scheduler.sync();
  expect(triggers()).toEqual([expect.objectContaining({ type: 'daily' })]);

  clock = new Date(2026, 3, 28, 6, 0);
  await scheduler.sync();
  const dates = triggers().map((t) => t.date!);
  expect(triggers().every((t) => t.type === 'date')).toBe(true);
  expect(dates.at(-1)).toEqual(new Date(2026, 4, 10, 8, 0));
});

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('a rebuild requested while another is running waits for it and then runs once', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid());
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const reconcile = jest
    .spyOn(ReminderNotifications.prototype, 'reconcile')
    .mockImplementationOnce(() => gate);

  const first = scheduler.sync();
  await settle();
  let waitingDone = false;
  const waiting = Promise.all([scheduler.sync(), scheduler.sync()]).then(() => {
    waitingDone = true;
  });
  await settle();
  expect(reconcile).toHaveBeenCalledTimes(1);
  expect(waitingDone).toBe(false);

  release();
  await Promise.all([first, waiting]);

  expect(reconcile).toHaveBeenCalledTimes(2);
  expect(fakeNotifications.scheduled.size).toBe(1);
  reconcile.mockRestore();
});

test('two schedulers in one process never rebuild at the same time', async () => {
  const db: Db = await createMigratedDb();
  const now = () => clock;
  const newId = () => `id-${String(++ids).padStart(4, '0')}`;
  const medications = new MedicationsRepository(db, newId, now);
  medications.create(valid());
  const turns = new Turns();
  const scheduler = () =>
    new ReminderScheduler(
      medications,
      new DoseEventsRepository(db, newId, now),
      new ReminderNotifications(text),
      now,
      200,
      turns,
    );
  let active = 0;
  let mostAtOnce = 0;
  const reconcile = jest
    .spyOn(ReminderNotifications.prototype, 'reconcile')
    .mockImplementation(async () => {
      active += 1;
      mostAtOnce = Math.max(mostAtOnce, active);
      await settle();
      active -= 1;
    });

  await Promise.all([scheduler().sync(), scheduler().sync()]);

  expect(reconcile).toHaveBeenCalledTimes(2);
  expect(mostAtOnce).toBe(1);
  reconcile.mockRestore();
});

test('a failed rebuild does not stop the next one from taking its turn', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid());
  const reconcile = jest
    .spyOn(ReminderNotifications.prototype, 'reconcile')
    .mockRejectedValueOnce(new Error('scheduler unavailable'));

  await expect(scheduler.sync()).rejects.toThrow('scheduler unavailable');
  await scheduler.sync();

  expect(fakeNotifications.scheduled.size).toBe(1);
  reconcile.mockRestore();
});

test('clearing reminders at sign-out waits for a rebuild in progress', async () => {
  const { medications, scheduler } = await setup();
  medications.create(valid());
  const notifications = new ReminderNotifications(text);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const reconcile = ReminderNotifications.prototype.reconcile;
  const spy = jest
    .spyOn(ReminderNotifications.prototype, 'reconcile')
    .mockImplementationOnce(async function (this: ReminderNotifications, requests) {
      await gate;
      return reconcile.call(this, requests);
    });

  const rebuild = scheduler.sync();
  await settle();
  const cleared = afterReminderRebuilds(() => notifications.cancelAll());
  release();
  await Promise.all([rebuild, cleared]);

  expect(fakeNotifications.scheduled.size).toBe(0);
  spy.mockRestore();
});
