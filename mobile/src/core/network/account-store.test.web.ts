import { DeviceAccountStore, rememberDevice } from './account-store';
import type { DeviceAccount } from './session';

const KEY = 'heartbp.linkedBrowser';

const account: DeviceAccount = {
  secret: 'device-secret',
  patientId: 'patient-1',
  tokens: {
    patientId: 'patient-1',
    accessToken: 'access-token-in-memory-only',
    accessExpiresAt: '2026-12-03T10:15:00Z',
    refreshToken: 'refresh-1',
    refreshExpiresAt: '2027-01-02T10:00:00Z',
  },
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

test('a computer kept linked stores the secret, account and refresh token in localStorage only', async () => {
  rememberDevice(true);
  await new DeviceAccountStore().save(account);

  expect(sessionStorage.length).toBe(0);
  expect(JSON.parse(localStorage.getItem(KEY) as string)).toEqual({
    secret: 'device-secret',
    patientId: 'patient-1',
    refreshToken: 'refresh-1',
    refreshExpiresAt: '2027-01-02T10:00:00Z',
  });
  expect(localStorage.getItem(KEY)).not.toContain('access-token-in-memory-only');
});

test('without "keep linked" the link lives in sessionStorage and ends with the tab', async () => {
  rememberDevice(false);
  await new DeviceAccountStore().save(account);

  expect(localStorage.length).toBe(0);
  expect(sessionStorage.getItem(KEY)).not.toBeNull();
});

test('changing the choice moves the link, and a reload finds it with a blank access token', async () => {
  rememberDevice(true);
  await new DeviceAccountStore().save(account);
  rememberDevice(false);
  await new DeviceAccountStore().save(account);

  expect(localStorage.length).toBe(0);
  const loaded = await new DeviceAccountStore().load();
  expect(loaded).toEqual({
    secret: 'device-secret',
    patientId: 'patient-1',
    tokens: {
      patientId: 'patient-1',
      accessToken: '',
      accessExpiresAt: new Date(0).toISOString(),
      refreshToken: 'refresh-1',
      refreshExpiresAt: '2027-01-02T10:00:00Z',
    },
  });
});

test('unlinking clears both storages', async () => {
  rememberDevice(true);
  await new DeviceAccountStore().save(account);
  sessionStorage.setItem(KEY, '{}');

  await new DeviceAccountStore().clear();

  expect(localStorage.length + sessionStorage.length).toBe(0);
  expect(await new DeviceAccountStore().load()).toBeNull();
});
