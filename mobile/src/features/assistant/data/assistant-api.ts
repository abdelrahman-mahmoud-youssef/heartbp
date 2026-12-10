import { ApiFailure, NetworkError, type ApiClient } from '@/core/network/api-client';
import type { SessionManager } from '@/core/network/session';
import { boolean, integer, object } from '@/core/network/wire';

import { decodeEvent, type AssistantEvent } from '../domain/conversation';
import { streamFetch } from './stream-fetch';

const STATUS_PATH = '/v1/assistant';
const CONSENT_PATH = '/v1/assistant/consent';
const MESSAGES_PATH = '/v1/assistant/messages';

export type AssistantStatus = {
  available: boolean;
  consent: boolean;
  dailyLimit: number;
  remainingToday: number;
};

const decodeStatus =
  (where: string) =>
  (body: unknown): AssistantStatus => {
    const o = object(body, where);
    return {
      available: boolean(o, 'available', where),
      consent: boolean(o, 'consent', where),
      dailyLimit: integer(o, 'daily_limit', where),
      remainingToday: integer(o, 'remaining_today', where),
    };
  };

export function getAssistantStatus(session: SessionManager): Promise<AssistantStatus> {
  return session.request('GET', STATUS_PATH, decodeStatus(STATUS_PATH));
}

export function setAssistantConsent(
  session: SessionManager,
  on: boolean,
): Promise<AssistantStatus> {
  return session.request(on ? 'POST' : 'DELETE', CONSENT_PATH, decodeStatus(CONSENT_PATH));
}

export type MessageRequest = {
  message: string;
  language: 'ar' | 'en';
  history: { role: 'user' | 'assistant'; text: string }[];
};

// Reads the server-sent events as they arrive; each "data:" line is one event.
async function readEvents(body: ReadableStream<Uint8Array>, onEvent: (e: AssistantEvent) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const frames = buffer.split('\n\n');
    buffer = done ? '' : (frames.pop() ?? '');
    for (const frame of frames) {
      const data = frame.split('\n').find((line) => line.startsWith('data: '));
      if (data == null) continue;
      try {
        const event = decodeEvent(JSON.parse(data.slice('data: '.length)));
        if (event != null) onEvent(event);
      } catch {
        continue;
      }
    }
    if (done) return;
  }
}

export function sendAssistantMessage(
  session: SessionManager,
  api: ApiClient,
  request: MessageRequest,
  onEvent: (e: AssistantEvent) => void,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = streamFetch,
): Promise<void> {
  return session.withAccessToken(async (token) => {
    let res: Response;
    try {
      res = await fetchImpl(api.url(MESSAGES_PATH), {
        method: 'POST',
        signal,
        headers: {
          Accept: 'text/event-stream',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(request),
      });
    } catch (error) {
      signal?.throwIfAborted();
      throw new NetworkError(MESSAGES_PATH, { cause: error });
    }
    if (!res.ok || res.body == null) {
      const json = await res.json().catch(() => undefined);
      throw ApiFailure.from(res.status, json);
    }
    await readEvents(res.body, onEvent);
  });
}
