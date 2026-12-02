import * as SecureStore from 'expo-secure-store';

import { deleteAppDatabase } from '@/core/db/open-database';

import { retirePhoneSignIn } from './retire-phone-sign-in';

jest.mock('@/core/db/open-database', () => ({ deleteAppDatabase: jest.fn(async () => undefined) }));

const stored = new Map<string, string>();

beforeEach(() => {
  stored.clear();
  jest.mocked(deleteAppDatabase).mockClear();
  jest
    .spyOn(SecureStore, 'getItemAsync')
    .mockImplementation(async (key) => stored.get(key) ?? null);
  jest.spyOn(SecureStore, 'deleteItemAsync').mockImplementation(async (key) => {
    stored.delete(key);
  });
});

afterEach(() => jest.restoreAllMocks());

test('an install from the phone sign-in era starts fresh once', async () => {
  stored.set('heartbp.session', '{"patient_id":"old"}');
  const resetOnboarding = jest.fn();

  await retirePhoneSignIn(resetOnboarding);
  await retirePhoneSignIn(resetOnboarding);

  expect(deleteAppDatabase).toHaveBeenCalledTimes(1);
  expect(resetOnboarding).toHaveBeenCalledTimes(1);
  expect(stored.has('heartbp.session')).toBe(false);
});

test('a device account install is left alone', async () => {
  stored.set('heartbp.deviceAccount', '{}');
  const resetOnboarding = jest.fn();

  await retirePhoneSignIn(resetOnboarding);

  expect(deleteAppDatabase).not.toHaveBeenCalled();
  expect(resetOnboarding).not.toHaveBeenCalled();
  expect(stored.has('heartbp.deviceAccount')).toBe(true);
});
