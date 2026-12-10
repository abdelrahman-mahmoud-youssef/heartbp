import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import type { DataServices } from '@/core/data-services';
import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';
import { SessionManager, type SessionTokens } from '@/core/network/session';
import type { Services } from '@/core/providers';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakeServer, json, type Call } from '../../../../test/fakes/fake-server';
import { registered } from '../../../../test/fakes/memory-account-store';
import { expectAccessible } from '../../../../test/screen-checks';
import { renderApp } from '../../../../test/render-app';
import { ConversationRepository } from '../data/conversation-repository';
import { streamFetch } from '../data/stream-fetch';
import { AssistantScreen } from './assistant-screen';
import { AssistantSettingsCard } from './assistant-settings-card';

jest.mock('../data/stream-fetch', () => ({ streamFetch: jest.fn() }));
jest.mock('expo-sqlite', () => ({
  ...jest.requireActual('expo-sqlite'),
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));
jest.mock('expo-speech', () => ({ speak: jest.fn(), stop: jest.fn(async () => undefined) }));
jest.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: {
    isRecognitionAvailable: () => false,
    requestPermissionsAsync: jest.fn(),
    supportsOnDeviceRecognition: () => false,
    start: jest.fn(),
    stop: jest.fn(),
  },
  useSpeechRecognitionEvent: () => undefined,
}));
jest.mock('@/core/settings', () => {
  const store = new Map<string, string>();
  const settingsStorage = {
    getItemSync: (k: string) => store.get(k) ?? null,
    setItemSync: (k: string, v: string) => void store.set(k, v),
    removeItemSync: (k: string) => store.delete(k),
  };
  return {
    settingsStorage,
    readSetting: (s: typeof settingsStorage, k: string) => s.getItemSync(k),
    __store: store,
  };
});

const tokens: SessionTokens = {
  patientId: 'patient-1',
  accessToken: 'access-1',
  accessExpiresAt: '2026-12-10T10:15:00Z',
  refreshToken: 'refresh-1',
  refreshExpiresAt: '2027-01-09T10:00:00Z',
};

const status = (over: Record<string, unknown> = {}) =>
  json(200, { available: true, consent: false, daily_limit: 20, remaining_today: 20, ...over });

function streamed(lines: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const l of lines) c.enqueue(encoder.encode(`data: ${l}\n\n`));
      c.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

async function setup(
  language: Language,
  handle: (call: Call) => Response,
  conversation?: ConversationRepository,
) {
  const { api, calls } = fakeServer(handle);
  const session = new SessionManager(api, registered(tokens));
  await session.load();
  const repo = conversation ?? new ConversationRepository(await createMigratedDb());
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 0 } } });
  await renderApp(
    <QueryClientProvider client={queryClient}>
      <AssistantScreen />
    </QueryClientProvider>,
    {
      language,
      services: { apiClient: api, session } as unknown as Services,
      data: { conversation: repo } as unknown as DataServices,
    },
  );
  return { calls, repo };
}

beforeEach(() => {
  jest.clearAllMocks();
  (jest.requireMock('@/core/settings') as { __store: Map<string, string> }).__store.clear();
});

test.each([
  ['ar', ar],
  ['en', en],
] as const)(
  'in %s the first use asks for consent, and allowing records it',
  async (language, text) => {
    const { calls } = await setup(language, (call) =>
      call.method === 'POST' ? status({ consent: true }) : status(),
    );
    expect(await screen.findByText(text.assistant.consentBody)).toBeOnTheScreen();
    expect(screen.getByTestId('assistant-call-first')).toBeOnTheScreen();
    expectAccessible('assistant-screen');

    await fireEvent.press(screen.getByTestId('assistant-allow'));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path === '/v1/assistant/consent')).toBe(
        true,
      ),
    );
  },
);

test('using it without data records no consent and opens the chat', async () => {
  const { calls } = await setup('en', () => status());
  await fireEvent.press(await screen.findByTestId('assistant-without'));
  expect(await screen.findByTestId('suggestion-latest')).toBeOnTheScreen();
  expect(calls.some((c) => c.path === '/v1/assistant/consent')).toBe(false);
});

test('an unavailable assistant says so', async () => {
  await setup('ar', () => status({ available: false }));
  expect(await screen.findByText(ar.assistant.unavailable)).toBeOnTheScreen();
});

test('a message streams into a saved reply, and a proposed reading opens the form prefilled', async () => {
  jest
    .mocked(streamFetch)
    .mockResolvedValue(
      streamed([
        '{"type":"text","text":"تمام، "}',
        '{"type":"text","text":"دي قرايتك."}',
        '{"type":"action","action":{"kind":"propose_reading","systolic_mmhg":128,"diastolic_mmhg":82}}',
        '{"type":"done"}',
      ]),
    );
  const { repo } = await setup('ar', () => status({ consent: true }));
  await fireEvent.changeText(await screen.findByTestId('assistant-input'), 'سجّل ضغطي ١٢٨ على ٨٢');
  await fireEvent.press(screen.getByTestId('assistant-send'));

  await waitFor(() => expect(repo.list().map((m) => m.role)).toEqual(['user', 'assistant']));
  const [question, reply] = repo.list();
  expect(question.text).toBe('سجّل ضغطي ١٢٨ على ٨٢');
  expect(reply).toMatchObject({ kind: 'text', text: 'تمام، دي قرايتك.' });
  expect(reply.actions).toEqual([
    { kind: 'propose_reading', systolicMmhg: 128, diastolicMmhg: 82, pulseBpm: null },
  ]);
  const sent = JSON.parse(String(jest.mocked(streamFetch).mock.calls[0][1]?.body));
  expect(sent).toEqual({ message: 'سجّل ضغطي ١٢٨ على ٨٢', language: 'ar', history: [] });
});

test('saved messages show the reply, the reading card, an emergency card and the deferral', async () => {
  const repo = new ConversationRepository(await createMigratedDb());
  const at = (n: number) => new Date(n);
  repo.save({
    id: 'a',
    role: 'assistant',
    kind: 'text',
    text: 'تمام.',
    redFlags: [],
    actions: [{ kind: 'propose_reading', systolicMmhg: 128, diastolicMmhg: 82, pulseBpm: 70 }],
    createdAt: at(1),
  });
  repo.save({
    id: 'b',
    role: 'assistant',
    kind: 'emergency',
    text: '',
    redFlags: ['chest_pain'],
    actions: [],
    createdAt: at(2),
  });
  repo.save({
    id: 'c',
    role: 'assistant',
    kind: 'deferral',
    text: '',
    redFlags: [],
    actions: [],
    createdAt: at(3),
  });
  await setup('ar', () => status({ consent: true }), repo);

  expect(await screen.findByTestId('reading-proposal')).toBeOnTheScreen();
  expect(screen.getByTestId('assistant-call')).toBeOnTheScreen();
  expect(screen.getByText(ar.clinical.assistant.doseDeferral)).toBeOnTheScreen();
  expectAccessible('assistant-screen');
});

test('settings show the data choice and withdraw it', async () => {
  const { api, calls } = fakeServer((call) =>
    call.method === 'DELETE' ? status({ consent: false }) : status({ consent: true }),
  );
  const session = new SessionManager(api, registered(tokens));
  await session.load();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 0 } } });
  await renderApp(
    <QueryClientProvider client={queryClient}>
      <AssistantSettingsCard />
    </QueryClientProvider>,
    { language: 'ar', services: { apiClient: api, session } as unknown as Services },
  );
  expect(await screen.findByText(ar.assistant.dataOn)).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId('assistant-consent-toggle'));

  expect(await screen.findByText(ar.assistant.dataOff)).toBeOnTheScreen();
  expect(calls.some((c) => c.method === 'DELETE' && c.path === '/v1/assistant/consent')).toBe(true);
});
