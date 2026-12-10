import { ApiFailure } from '@/core/network/api-client';
import { SessionManager, type SessionTokens } from '@/core/network/session';

import { fakeServer } from '../../../../test/fakes/fake-server';
import { registered } from '../../../../test/fakes/memory-account-store';
import type { AssistantEvent } from '../domain/conversation';
import { sendAssistantMessage } from './assistant-api';

jest.mock('./stream-fetch', () => ({ streamFetch: jest.fn() }));

const tokens: SessionTokens = {
  patientId: 'patient-1',
  accessToken: 'access-1',
  accessExpiresAt: '2026-12-10T10:15:00Z',
  refreshToken: 'refresh-1',
  refreshExpiresAt: '2027-01-09T10:00:00Z',
};

async function session() {
  const { api } = fakeServer(() => new Response(null, { status: 500 }));
  const s = new SessionManager(api, registered(tokens));
  await s.load();
  return { s, api };
}

function streamed(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
  return new Response(body, { status, headers: { 'content-type': 'text/event-stream' } });
}

test('events are read as they arrive, even when a frame is split across chunks', async () => {
  const { s, api } = await session();
  const seen: AssistantEvent[] = [];
  let sent: RequestInit | undefined;
  await sendAssistantMessage(
    s,
    api,
    { message: 'ضغطي', language: 'ar', history: [] },
    (e) => seen.push(e),
    undefined,
    async (_url, init) => {
      sent = init;
      return streamed([
        'data: {"type":"text","text":"أهلا "}\n\ndata: {"type":"te',
        'xt","text":"بحضرتك."}\n\n',
        'data: {"type":"action","action":{"kind":"open_screen","screen":"breathing"}}\n\ndata: {"type":"later-feature"}\n\n',
        'data: {"type":"done"}\n\n',
      ]);
    },
  );
  expect(seen).toEqual([
    { type: 'text', text: 'أهلا ' },
    { type: 'text', text: 'بحضرتك.' },
    { type: 'action', action: { kind: 'open_screen', screen: 'breathing' } },
    { type: 'done' },
  ]);
  expect((sent?.headers as Record<string, string>).Authorization).toBe('Bearer access-1');
  expect(JSON.parse(String(sent?.body))).toEqual({ message: 'ضغطي', language: 'ar', history: [] });
});

test('a refused message becomes an ApiFailure with its code', async () => {
  const { s, api } = await session();
  const refused = sendAssistantMessage(
    s,
    api,
    { message: 'x', language: 'ar', history: [] },
    () => undefined,
    undefined,
    async () =>
      new Response(
        JSON.stringify({
          error: { code: 'assistant_daily_limit', message: 'x', fields: {}, request_id: 'r' },
        }),
        {
          status: 429,
          headers: { 'content-type': 'application/json' },
        },
      ),
  );
  await expect(refused).rejects.toBeInstanceOf(ApiFailure);
  await expect(refused).rejects.toMatchObject({ code: 'assistant_daily_limit' });
});
