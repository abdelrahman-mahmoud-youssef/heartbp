import type { Db } from '@/core/db/db';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakeNotifications } from '../../../../test/fakes/expo-notifications';
import { fakeStorage } from '../../../../test/fakes/kv-store';
import { validateMedication } from '../domain/medication-input';
import { EVERY_DAY } from '../domain/weekdays';
import {
  refreshRemindersInBackground,
  type BackgroundRefreshDeps,
} from './background-reminder-refresh';
import { MedicationsRepository } from './medications-repository';
import { ReminderNotifications } from './reminder-notifications';

const text = () => ({
  title: 'Time for your medicine',
  body: 'Open HeartBP to see what to take.',
  channelName: 'Medication reminders',
  channelDescription: 'Reminders at each dose time',
  measureTitle: 'measure title',
  measureBody: 'measure body',
});

const now = () => new Date(2026, 3, 20, 6, 0);

function medication(endDate: string | null = null) {
  const result = validateMedication({
    name: 'Amlodipine',
    doseText: '1 tablet 5 mg',
    instructions: '',
    times: ['08:00'],
    weekdays: EVERY_DAY,
    startDate: '2026-04-01',
    endDate,
  });
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

async function setup(change: Partial<BackgroundRefreshDeps> = {}) {
  const db: Db = await createMigratedDb();
  let ids = 0;
  const medications = new MedicationsRepository(db, () => `id-${++ids}`, now);
  const close = jest.fn();
  const openDatabase = jest.fn(async () => ({ db, close }));
  const deps: BackgroundRefreshDeps = {
    isSignedIn: async () => true,
    liveScheduler: () => null,
    openDatabase,
    isMigrated: () => true,
    notifications: new ReminderNotifications(text),
    maxPending: 60,
    now,
    ...change,
  };
  return { medications, deps, close, openDatabase };
}

const reminderIds = () => [...fakeNotifications.scheduled.keys()].sort();

beforeEach(() => fakeNotifications.reset());

test('a background run schedules reminders from the local copy and closes its connection', async () => {
  const { medications, deps, close } = await setup();
  medications.create(medication());

  await expect(refreshRemindersInBackground(deps)).resolves.toBe('refreshed');

  expect([...fakeNotifications.scheduled.values()].map((n) => n.trigger)).toEqual([
    expect.objectContaining({ type: 'daily', hour: 8, minute: 0 }),
  ]);
  expect(close).toHaveBeenCalledTimes(1);
});

test('a background run schedules the one-off reminders of a course ending inside the window', async () => {
  const { medications, deps } = await setup();
  medications.create(medication('2026-04-22'));

  await refreshRemindersInBackground(deps);

  expect(reminderIds()).toHaveLength(3);
  expect(reminderIds().every((id) => /T08:00$/.test(id))).toBe(true);
});

test('a background run removes the reminders of a stopped medication', async () => {
  const { medications, deps } = await setup();
  const id = medications.create(medication());
  await refreshRemindersInBackground(deps);
  expect(fakeNotifications.scheduled.size).toBe(1);
  medications.stop(id);

  await refreshRemindersInBackground(deps);

  expect(fakeNotifications.scheduled.size).toBe(0);
});

test('signed out, nothing is opened or scheduled', async () => {
  const { deps, openDatabase } = await setup({ isSignedIn: async () => false });

  await expect(refreshRemindersInBackground(deps)).resolves.toBe('signedOut');

  expect(openDatabase).not.toHaveBeenCalled();
  expect(fakeNotifications.calls.scheduled).toEqual([]);
});

test('with no database key on the device, nothing is scheduled', async () => {
  const { deps } = await setup({ openDatabase: async () => null });

  await expect(refreshRemindersInBackground(deps)).resolves.toBe('noDatabase');

  expect(fakeNotifications.calls.scheduled).toEqual([]);
});

test('before the app has applied a new migration, the run leaves reminders alone', async () => {
  const { medications, deps, close } = await setup({ isMigrated: () => false });
  medications.create(medication());

  await expect(refreshRemindersInBackground(deps)).resolves.toBe('notMigrated');

  expect(fakeNotifications.calls.scheduled).toEqual([]);
  expect(close).toHaveBeenCalledTimes(1);
});

test('a failing run still closes its connection', async () => {
  const notifications = new ReminderNotifications(text);
  jest.spyOn(notifications, 'reconcile').mockRejectedValue(new Error('scheduler unavailable'));
  const { medications, deps, close } = await setup({ notifications });
  medications.create(medication());

  await expect(refreshRemindersInBackground(deps)).rejects.toThrow('scheduler unavailable');

  expect(close).toHaveBeenCalledTimes(1);
});

test('with the app in memory, the run reuses its scheduler and opens no connection of its own', async () => {
  const live = { sync: jest.fn().mockResolvedValue(undefined) };
  const { deps, openDatabase } = await setup({ liveScheduler: () => live });

  await expect(refreshRemindersInBackground(deps)).resolves.toBe('refreshedLive');

  expect(live.sync).toHaveBeenCalledTimes(1);
  expect(openDatabase).not.toHaveBeenCalled();
});

test('signed out, even a live scheduler is left alone', async () => {
  const live = { sync: jest.fn() };
  const { deps } = await setup({ isSignedIn: async () => false, liveScheduler: () => live });

  await expect(refreshRemindersInBackground(deps)).resolves.toBe('signedOut');

  expect(live.sync).not.toHaveBeenCalled();
});

test('a background run keeps the daily measuring reminder in the plan', async () => {
  fakeStorage.items.set('heartbp.measuringReminderTime', '07:30');
  const { medications, deps } = await setup();
  medications.create(medication());

  await refreshRemindersInBackground(deps);

  expect(fakeNotifications.scheduled.get('reminder-measure-daily')?.trigger).toEqual(
    expect.objectContaining({ type: 'daily', hour: 7, minute: 30 }),
  );
  expect(fakeNotifications.scheduled.size).toBe(2);
  fakeStorage.reset();
});
