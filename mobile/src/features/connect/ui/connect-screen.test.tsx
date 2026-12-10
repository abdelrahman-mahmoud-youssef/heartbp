import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';
import { SessionManager, type SessionTokens } from '@/core/network/session';
import type { DeviceControl, Services } from '@/core/providers';

import { apiError, fakeServer, json, type Call } from '../../../../test/fakes/fake-server';
import { registered } from '../../../../test/fakes/memory-account-store';
import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
import { ConnectScreen } from './connect-screen';

jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({ request: 'handle-1' }) }));

const pending = () =>
  json(200, {
    client_name: 'Claude',
    redirect_host: 'claude.ai',
    expires_at: '2026-12-10T10:10:00Z',
  });

const tokens: SessionTokens = {
  patientId: 'patient-1',
  accessToken: 'access-1',
  accessExpiresAt: '2026-12-10T10:15:00Z',
  refreshToken: 'refresh-1',
  refreshExpiresAt: '2027-01-09T10:00:00Z',
};

async function setup(language: Language, handle: (call: Call) => Response, linked = false) {
  const { api, calls } = fakeServer(handle);
  const session = new SessionManager(api, registered(tokens));
  await session.load();
  const services = { apiClient: api, session } as unknown as Services;
  const device = { linked } as DeviceControl;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 0 } } });
  await renderApp(
    <QueryClientProvider client={queryClient}>
      <ConnectScreen />
    </QueryClientProvider>,
    { language, services, device },
  );
  return calls;
}

beforeEach(() => {
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

test.each([
  ['ar', ar],
  ['en', en],
] as const)(
  'in %s the page names the client, what it reads and where it returns',
  async (language, text) => {
    await setup(language, () => pending());

    expect(await screen.findByText(text.connect.readOnly)).toBeOnTheScreen();
    expect(screen.getByText(text.connect.shared.medications)).toBeOnTheScreen();
    expect(screen.getByText(/claude\.ai/)).toBeOnTheScreen();
    expect(screen.getAllByText(/Claude/).length).toBeGreaterThan(1);
    expectAccessible('connect-screen');
  },
);

test('allowing sends the code and opens the client with its one-time code', async () => {
  const calls = await setup('en', (call) =>
    call.method === 'GET' ? pending() : json(200, { redirect_to: 'https://claude.ai/cb?code=x' }),
  );
  await fireEvent.changeText(await screen.findByLabelText(en.link.codeField), 'ABCD EFGH');
  await fireEvent.press(screen.getByTestId('connect-allow'));

  await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith('https://claude.ai/cb?code=x'));
  const approvals = calls.filter((c) => c.path === '/oauth/requests/handle-1/approve');
  expect(approvals.map((a) => a.body)).toEqual([{ code: 'ABCD EFGH' }]);
});

test('a wrong code shows the error and opens nothing', async () => {
  await setup('en', (call) =>
    call.method === 'GET' ? pending() : apiError(401, 'link_code_invalid'),
  );
  await fireEvent.changeText(await screen.findByLabelText(en.link.codeField), 'ZZZZ9999');
  jest.mocked(Linking.openURL).mockClear();
  await fireEvent.press(screen.getByTestId('connect-allow'));

  expect(await screen.findByText(en.apiErrors.linkCodeInvalid)).toBeOnTheScreen();
  expect(Linking.openURL).not.toHaveBeenCalled();
});

test('declining returns to the client with the refusal', async () => {
  await setup('en', (call) =>
    call.method === 'GET'
      ? pending()
      : json(200, { redirect_to: 'https://claude.ai/cb?error=access_denied' }),
  );
  await fireEvent.press(await screen.findByTestId('connect-deny'));

  await waitFor(() =>
    expect(Linking.openURL).toHaveBeenCalledWith('https://claude.ai/cb?error=access_denied'),
  );
});

test('an expired request says so', async () => {
  await setup('ar', () => apiError(404, 'authorization_request_invalid'));

  expect(await screen.findByText(ar.apiErrors.connectExpired)).toBeOnTheScreen();
});

test('a linked browser or the app allows with one press, no code', async () => {
  const calls = await setup(
    'en',
    (call) =>
      call.method === 'GET' ? pending() : json(200, { redirect_to: 'https://claude.ai/cb?code=y' }),
    true,
  );
  expect(screen.queryByLabelText(en.link.codeField)).toBeNull();
  await fireEvent.press(await screen.findByTestId('connect-allow'));

  await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith('https://claude.ai/cb?code=y'));
  const approve = calls.find((c) => c.path === '/oauth/requests/handle-1/approve-session');
  expect(approve?.auth).toBe('Bearer access-1');
  expectAccessible('connect-screen');
});

test('an unlinked browser can open the app to allow', async () => {
  await setup('ar', () => pending());
  await fireEvent.press(await screen.findByTestId('connect-open-app'));

  expect(Linking.openURL).toHaveBeenCalledWith('heartbp://connect?request=handle-1');
});
