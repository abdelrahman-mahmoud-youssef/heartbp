import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { chooseLanguage } from '@/core/i18n/choose-language';

import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';
import { SessionManager, type SessionTokens } from '@/core/network/session';
import type { DeviceControl, Services } from '@/core/providers';
import type { ReminderNotifications } from '@/features/medications/data/reminder-notifications';

import { apiError, fakeServer, noContent, type Call } from '../../../../test/fakes/fake-server';
import { MemoryAccountStore, registered } from '../../../../test/fakes/memory-account-store';
import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
import { AccountScreen } from './account-screen';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
}));
jest.mock('@/core/i18n/choose-language', () => ({ chooseLanguage: jest.fn() }));
jest.mock('@/features/assistant/ui/assistant-settings-card', () => ({
  AssistantSettingsCard: () => null,
}));

const tokens: SessionTokens = {
  patientId: 'patient-1',
  accessToken: 'access-1',
  accessExpiresAt: '2026-11-27T10:15:00Z',
  refreshToken: 'refresh-1',
  refreshExpiresAt: '2026-12-27T10:00:00Z',
};

async function setup(
  language: Language,
  handle: (call: Call) => Response | Promise<Response>,
  store: MemoryAccountStore = registered(tokens),
) {
  const { api, calls } = fakeServer(handle);
  const session = new SessionManager(api, store);
  await session.load();
  const device: DeviceControl = {
    linked: true,
    resetDevice: jest.fn(async () => undefined),
    joinAccount: jest.fn(async () => undefined),
    startAccount: jest.fn(async () => undefined),
  };
  const services = {
    apiClient: api,
    session,
    notifications: {} as ReminderNotifications,
    database: { status: 'opening' },
    retryDatabase: jest.fn(),
    acknowledgeDatabaseReset: jest.fn(),
  } satisfies Services;
  await renderApp(<AccountScreen />, { language, services, device });
  return { calls, device };
}

beforeEach(() => jest.clearAllMocks());

describe.each(['ar', 'en'] as const)('in %s', (language) => {
  test('there is no sign-out, only deleting the data', async () => {
    await setup(language, () => noContent());

    expectAccessible('account-screen');
    expect(screen.queryByText(/sign out|تسجيل الخروج/i)).toBeNull();
    expect(
      screen.getByRole('button', { name: text(language, 'account.deleteData') }),
    ).toBeOnTheScreen();
  });

  test('the account screen leads to the emergency number', async () => {
    await setup(language, () => noContent());

    await fireEvent.press(screen.getByTestId('open-emergency-number'));

    expect(router.push).toHaveBeenCalledWith('/emergency-number');
  });

  test('the account screen leads to the emergency contacts', async () => {
    await setup(language, () => noContent());

    await fireEvent.press(screen.getByTestId('open-emergency-contacts'));

    expect(router.push).toHaveBeenCalledWith('/emergency-contacts');
  });

  test('the language can be switched, and the current one is marked', async () => {
    await setup(language, () => noContent());
    const other = language === 'ar' ? 'en' : 'ar';

    expect(screen.getByTestId(`language-${language}`).props.accessibilityState).toEqual({
      checked: true,
    });
    await fireEvent.press(screen.getByTestId(`language-${language}`));
    expect(chooseLanguage).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(`language-${other}`));

    expect(chooseLanguage).toHaveBeenCalledWith(other);
  });

  test('deleting the data asks first, then deletes on the server before the device', async () => {
    const { calls, device } = await setup(language, () => noContent());

    await fireEvent.press(
      screen.getByRole('button', { name: text(language, 'account.deleteData') }),
    );
    expect(calls).toHaveLength(0);
    expect(
      screen.getByRole('header', { name: text(language, 'account.deleteTitle') }),
    ).toBeOnTheScreen();
    expectAccessible('delete-account-screen');
    await fireEvent.press(screen.getByTestId('confirm-delete'));

    await waitFor(() => expect(device.resetDevice).toHaveBeenCalledTimes(1));
    expect(calls.map((c) => [c.method, c.path, c.auth])).toEqual([
      ['DELETE', '/v1/me', 'Bearer access-1'],
    ]);
  });

  test('a phone that never reached the server deletes its data offline', async () => {
    const store = new MemoryAccountStore();
    const { calls, device } = await setup(
      language,
      () => {
        throw new TypeError('Network request failed');
      },
      store,
    );

    await fireEvent.press(
      screen.getByRole('button', { name: text(language, 'account.deleteData') }),
    );
    await fireEvent.press(screen.getByTestId('confirm-delete'));

    await waitFor(() => expect(device.resetDevice).toHaveBeenCalledTimes(1));
    expect(calls).toEqual([]);
  });

  test('a failed deletion keeps everything on the device and says why', async () => {
    const { device } = await setup(language, () => apiError(503, 'dependency_unavailable'));

    await fireEvent.press(
      screen.getByRole('button', { name: text(language, 'account.deleteData') }),
    );
    await fireEvent.press(screen.getByTestId('confirm-delete'));

    expect(
      await screen.findByText(text(language, 'apiErrors.serverUnavailable')),
    ).toBeOnTheScreen();
    expect(device.resetDevice).not.toHaveBeenCalled();
  });
});

function text(language: Language, key: string): string {
  const file: unknown = language === 'ar' ? ar : en;
  return key.split('.').reduce<any>((node, part) => node[part], file);
}
