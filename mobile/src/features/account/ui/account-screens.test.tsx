import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { chooseLanguage } from '@/core/i18n/choose-language';

import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import { createDataServices } from '@/core/data-services';
import type { Db } from '@/core/db/db';
import type { Language } from '@/core/i18n/language';
import type { SyncEngine } from '@/core/network/sync-engine';
import { SessionManager, type SessionTokens, type TokenStore } from '@/core/network/session';
import type { Services, SessionControl } from '@/core/providers';
import { ReminderNotifications } from '@/features/medications/data/reminder-notifications';
import { validateMedication } from '@/features/medications/domain/medication-input';
import { EVERY_DAY } from '@/features/medications/domain/weekdays';

import {
  apiError,
  fakeServer,
  json,
  noContent,
  type Call,
} from '../../../../test/fakes/fake-server';
import { createMigratedDb } from '../../../../test/create-test-db';
import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
import { AccountScreen } from './account-screen';
import { CodeScreen } from './code-screen';
import { PhoneScreen } from './phone-screen';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(),
}));
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'ar', regionCode: 'SA' }],
}));
jest.mock('@/core/i18n/choose-language', () => ({ chooseLanguage: jest.fn() }));

const session: SessionTokens = {
  patientId: 'patient-1',
  accessToken: 'access-1',
  accessExpiresAt: '2026-11-27T10:15:00Z',
  refreshToken: 'refresh-1',
  refreshExpiresAt: '2026-12-27T10:00:00Z',
};

const wireSession = {
  patient_id: 'patient-1',
  access_token: 'access-1',
  access_expires_at: '2026-11-27T10:15:00Z',
  refresh_token: 'refresh-1',
  refresh_expires_at: '2026-12-27T10:00:00Z',
};

class MemoryStore implements TokenStore {
  constructor(public tokens: SessionTokens | null) {}
  load = async () => this.tokens;
  save = async (t: SessionTokens) => void (this.tokens = t);
  clear = async () => void (this.tokens = null);
}

async function setup(
  ui: React.ReactElement,
  language: Language,
  handle: (call: Call) => Response | Promise<Response>,
  signedIn = false,
) {
  const { api, calls } = fakeServer(handle);
  const sessionManager = new SessionManager(api, new MemoryStore(signedIn ? session : null));
  await sessionManager.load();
  const control: SessionControl = {
    status: signedIn ? 'signedIn' : 'signedOut',
    signIn: jest.fn(async () => undefined),
    endSession: jest.fn(async () => undefined),
  };
  const services = {
    apiClient: api,
    session: sessionManager,
    notifications: {} as ReminderNotifications,
    database: { status: 'opening' },
    retryDatabase: jest.fn(),
    acknowledgeDatabaseReset: jest.fn(),
  } satisfies Services;
  const db: Db = await createMigratedDb();
  const data = createDataServices(
    db,
    sessionManager,
    new ReminderNotifications(() => ({
      title: 't',
      body: 'b',
      channelName: 'c',
      channelDescription: 'd',
      measureTitle: 'measure title',
      measureBody: 'measure body',
    })),
  );
  engines.push(data.syncEngine);
  await renderApp(ui, { language, services, session: control, data });
  return { calls, control, db, data };
}

const engines: SyncEngine[] = [];

beforeEach(() => jest.clearAllMocks());
afterEach(() => engines.splice(0).forEach((engine) => engine.dispose()));

describe.each(['ar', 'en'] as const)('in %s', (language) => {
  test('the phone screen defaults to the device region and sends the number with it', async () => {
    const { calls } = await setup(<PhoneScreen />, language, () =>
      json(202, { resend_after_seconds: 60 }),
    );

    expect(screen.getByRole('header')).toBeOnTheScreen();
    expect(screen.getByText(/966/)).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText(phoneLabel(language)), '٠٥٠١٢٣٤٥٦٧');
    await fireEvent.press(screen.getByTestId('send-code'));

    expect(calls).toEqual([
      expect.objectContaining({
        method: 'POST',
        path: '/v1/auth/otp/request',
        body: { phone: '0501234567', region: 'SA' },
        auth: null,
      }),
    ]);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/code',
      params: { phone: '0501234567', region: 'SA', resendAfter: '60' },
    });
    expectAccessible('phone-screen');
  });

  test('the phone screen checks the field before calling the server', async () => {
    const { calls } = await setup(<PhoneScreen />, language, () => json(202, {}));

    await fireEvent.press(screen.getByTestId('send-code'));

    expect(calls).toHaveLength(0);
    expect(screen.getByText(text(language, 'signIn.phoneRequired'))).toBeOnTheScreen();
  });

  test('the phone screen shows a server rejection of the number on the field', async () => {
    await setup(<PhoneScreen />, language, () =>
      apiError(422, 'validation_failed', { phone: 'invalid' }),
    );

    await fireEvent.changeText(screen.getByLabelText(phoneLabel(language)), '0501234567');
    await fireEvent.press(screen.getByTestId('send-code'));

    expect(screen.getByText(text(language, 'signIn.phoneInvalid'))).toBeOnTheScreen();
  });

  test('the phone screen explains a lost connection', async () => {
    await setup(<PhoneScreen />, language, () => {
      throw new TypeError('Network request failed');
    });

    await fireEvent.changeText(screen.getByLabelText(phoneLabel(language)), '0501234567');
    await fireEvent.press(screen.getByTestId('send-code'));

    expect(screen.getByText(text(language, 'apiErrors.network'))).toBeOnTheScreen();
  });

  test('a correct code signs the patient in', async () => {
    jest
      .mocked(useLocalSearchParams)
      .mockReturnValue({ phone: '0501234567', region: 'SA', resendAfter: '60' });
    const { calls, control } = await setup(<CodeScreen />, language, () => json(200, wireSession));

    await fireEvent.changeText(screen.getByLabelText(text(language, 'signIn.codeLabel')), '٤٨٢٩١٠');
    await fireEvent.press(screen.getByTestId('confirm-code'));

    expect(calls[0]).toEqual(
      expect.objectContaining({
        path: '/v1/auth/otp/verify',
        body: { phone: '0501234567', region: 'SA', code: '482910' },
      }),
    );
    expect(control.signIn).toHaveBeenCalledWith(session);
    expectAccessible('code-screen');
  });

  test('a wrong code says so and does not sign in', async () => {
    jest
      .mocked(useLocalSearchParams)
      .mockReturnValue({ phone: '0501234567', region: 'SA', resendAfter: '60' });
    const { control } = await setup(<CodeScreen />, language, () => apiError(401, 'otp_invalid'));

    await fireEvent.changeText(screen.getByLabelText(text(language, 'signIn.codeLabel')), '000000');
    await fireEvent.press(screen.getByTestId('confirm-code'));

    expect(screen.getByText(text(language, 'apiErrors.otpInvalid'))).toBeOnTheScreen();
    expect(control.signIn).not.toHaveBeenCalled();
  });

  test('a new code can be asked for only after the wait', async () => {
    jest.useFakeTimers();
    jest
      .mocked(useLocalSearchParams)
      .mockReturnValue({ phone: '0501234567', region: 'SA', resendAfter: '2' });
    const { calls } = await setup(<CodeScreen />, language, () =>
      json(202, { resend_after_seconds: 60 }),
    );

    expect(screen.getByTestId('resend-code')).toBeDisabled();
    for (let second = 0; second < 2; second++) {
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
    }
    expect(screen.getByTestId('resend-code')).toBeEnabled();
    await fireEvent.press(screen.getByTestId('resend-code'));

    expect(calls.map((c) => c.path)).toEqual(['/v1/auth/otp/request']);
    expect(screen.getByText(text(language, 'signIn.codeResent'))).toBeOnTheScreen();
    expect(screen.getByTestId('resend-code')).toBeDisabled();
    jest.useRealTimers();
  });

  test('signing out ends the session even when the server cannot be reached', async () => {
    const { calls, control } = await setup(
      <AccountScreen />,
      language,
      () => {
        throw new TypeError('Network request failed');
      },
      true,
    );

    await fireEvent.press(screen.getByRole('button', { name: text(language, 'account.signOut') }));

    await waitFor(() => expect(control.endSession).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(
      calls.filter((c) => c.path.startsWith('/v1/auth')).map((c) => [c.method, c.path, c.auth]),
    ).toEqual([['POST', '/v1/auth/logout', 'Bearer access-1']]);
    expectAccessible('account-screen');
  });

  test('signing out with changes not yet in the account asks first', async () => {
    const { control, data } = await setup(
      <AccountScreen />,
      language,
      ({ path }) =>
        path.startsWith('/v1/sync') ? apiError(503, 'dependency_unavailable') : noContent(),
      true,
    );
    const result = validateMedication({
      name: 'Amlodipine',
      doseText: '5 mg',
      instructions: '',
      times: ['08:00'],
      weekdays: EVERY_DAY,
      startDate: '2026-11-27',
      endDate: null,
    });
    if (!result.ok) throw new Error('invalid');
    data.medications.create(result.value);

    await fireEvent.press(screen.getByRole('button', { name: text(language, 'account.signOut') }));

    expect(await screen.findByTestId('unsaved-changes-screen')).toBeOnTheScreen();
    expect(control.endSession).not.toHaveBeenCalled();
    expectAccessible('unsaved-changes-screen');
    await fireEvent.press(screen.getByRole('button', { name: text(language, 'account.stay') }));
    expect(control.endSession).not.toHaveBeenCalled();
    expect(screen.getByTestId('account-screen')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: text(language, 'account.signOut') }));
    await fireEvent.press(await screen.findByTestId('sign-out-anyway'));
    expect(control.endSession).toHaveBeenCalledTimes(1);
  });

  test('the account screen leads to the emergency number', async () => {
    await setup(<AccountScreen />, language, () => noContent(), true);

    await fireEvent.press(screen.getByTestId('open-emergency-number'));

    expect(router.push).toHaveBeenCalledWith('/emergency-number');
  });

  test('the language can be switched before sign-in, and the current one is marked', async () => {
    await setup(<PhoneScreen />, language, () => noContent());
    const other = language === 'ar' ? 'en' : 'ar';

    expect(screen.getByTestId(`language-${language}`).props.accessibilityState).toEqual({
      checked: true,
    });
    await fireEvent.press(screen.getByTestId(`language-${language}`));
    expect(chooseLanguage).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(`language-${other}`));

    expect(chooseLanguage).toHaveBeenCalledWith(other);
  });

  test('the account screen leads to the emergency contacts', async () => {
    await setup(<AccountScreen />, language, () => noContent(), true);

    await fireEvent.press(screen.getByTestId('open-emergency-contacts'));

    expect(router.push).toHaveBeenCalledWith('/emergency-contacts');
  });

  test('deleting the account asks first, then deletes on the server before the device', async () => {
    const { calls, control } = await setup(<AccountScreen />, language, () => noContent(), true);

    await fireEvent.press(
      screen.getByRole('button', { name: text(language, 'account.deleteAccount') }),
    );
    expect(calls).toHaveLength(0);
    expect(
      screen.getByRole('header', { name: text(language, 'account.deleteTitle') }),
    ).toBeOnTheScreen();
    expectAccessible('delete-account-screen');
    await fireEvent.press(screen.getByTestId('confirm-delete'));

    expect(calls.map((c) => [c.method, c.path])).toEqual([['DELETE', '/v1/me']]);
    expect(control.endSession).toHaveBeenCalledTimes(1);
  });

  test('a failed deletion keeps everything on the device and says why', async () => {
    const { control } = await setup(
      <AccountScreen />,
      language,
      () => apiError(503, 'dependency_unavailable'),
      true,
    );

    await fireEvent.press(
      screen.getByRole('button', { name: text(language, 'account.deleteAccount') }),
    );
    await fireEvent.press(screen.getByTestId('confirm-delete'));

    expect(control.endSession).not.toHaveBeenCalled();
    expect(screen.getByText(text(language, 'apiErrors.serverUnavailable'))).toBeOnTheScreen();
  });
});

function text(language: Language, key: string): string {
  const file: unknown = language === 'ar' ? ar : en;
  return key.split('.').reduce<any>((node, part) => node[part], file);
}

function phoneLabel(language: Language) {
  return text(language, 'signIn.phoneLabel');
}
