import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';
import type { Services } from '@/core/providers';

import { apiError, fakeServer, json, type Call } from '../../../../test/fakes/fake-server';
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

async function setup(language: Language, handle: (call: Call) => Response) {
  const { api, calls } = fakeServer(handle);
  const services = { apiClient: api } as unknown as Services;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 0 } } });
  await renderApp(
    <QueryClientProvider client={queryClient}>
      <ConnectScreen />
    </QueryClientProvider>,
    { language, services },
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
