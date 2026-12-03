import { openAppDatabase } from '@/core/db/open-database';
import { readSetting, settingsStorage } from '@/core/settings';
import { pickFromAddressBook } from '@/features/emergency/data/address-book';
import { ReminderNotifications } from '@/features/medications/data/reminder-notifications';

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(async (name: string) => ({ databaseName: name })),
}));
jest.mock('drizzle-orm/expo-sqlite', () => ({
  drizzle: (client: unknown) => ({ $client: client }),
}));

test('the browser opens its database in memory only', async () => {
  const { openDatabaseAsync } = jest.requireMock('expo-sqlite');

  const { db, reset } = await openAppDatabase();

  expect(openDatabaseAsync).toHaveBeenCalledWith(':memory:', { enableChangeListener: true });
  expect(db.$client).toEqual({ databaseName: ':memory:' });
  expect(reset).toBe(false);
});

test('settings live in localStorage, and patient data has no place there', () => {
  localStorage.clear();
  settingsStorage.setItemSync('heartbp.language', 'ar');

  expect(readSetting(settingsStorage, 'heartbp.language')).toBe('ar');
  expect(Object.keys(localStorage)).toEqual(['heartbp.language']);
});

test('phone-only features answer from their web stand-ins', async () => {
  const notifications = new ReminderNotifications(() => ({
    title: 't',
    body: 'b',
    measureTitle: 'm',
    measureBody: 'mb',
    channelName: 'c',
    channelDescription: 'd',
  }));

  expect(await notifications.permission()).toBe('denied');
  await expect(notifications.reconcile([])).resolves.toBeUndefined();
  expect(await pickFromAddressBook()).toEqual({ status: 'cancelled' });
});
