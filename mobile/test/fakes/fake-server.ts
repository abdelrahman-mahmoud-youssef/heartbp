import { ApiClient } from '@/core/network/api-client';

export type Call = { method: string; path: string; auth: string | null; body: any };

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

export function apiError(status: number, code: string, fields: Record<string, string> = {}) {
  return json(status, { error: { code, message: code, fields, request_id: 'req-1' } });
}

// The real ApiClient over a scripted fetch, so request shapes and error decoding are exercised.
export function fakeServer(handle: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const headers = init.headers as Record<string, string>;
    const call: Call = {
      method: String(init.method),
      path: url.replace('http://api.test', ''),
      auth: headers.Authorization ?? null,
      body: init.body == null ? undefined : JSON.parse(String(init.body)),
    };
    calls.push(call);
    return handle(call);
  }) as unknown as typeof fetch;
  return { calls, api: new ApiClient('http://api.test', () => 'ar', fetchImpl) };
}
