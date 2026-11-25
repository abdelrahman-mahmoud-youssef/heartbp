import { ApiClient, ApiFailure, NetworkError } from './api-client';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function html(status: number): Response {
  return new Response('<html>Bad Gateway</html>', {
    status,
    headers: { 'Content-Type': 'text/html' },
  });
}

const identity = (body: unknown) => body;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

async function run<T>(promise: Promise<T>): Promise<T> {
  const settled = promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
  await jest.runAllTimersAsync();
  const result = await settled;
  if ('error' in result) throw result.error;
  return result.value;
}

test('sends Accept-Language and decodes a JSON body', async () => {
  const fetchImpl = jest.fn(async () => json(200, { status: 'ok' }));
  const client = new ApiClient('https://api.test', () => 'ar', fetchImpl);

  await expect(run(client.request('GET', '/healthz', identity))).resolves.toEqual({ status: 'ok' });
  expect(fetchImpl).toHaveBeenCalledWith(
    'https://api.test/healthz',
    expect.objectContaining({ headers: expect.objectContaining({ 'Accept-Language': 'ar' }) }),
  );
});

test('decodes the API error shape into ApiFailure', async () => {
  const fetchImpl = jest.fn(async () =>
    json(422, {
      error: {
        code: 'reading_implausible',
        message: 'x',
        fields: { systolic_mmhg: 'not_above_diastolic' },
        request_id: 'req-1',
      },
    }),
  );
  const client = new ApiClient('https://api.test', () => 'en', fetchImpl);

  const failure = await run(client.request('POST', '/v1/readings', identity, { body: {} })).catch(
    (e: unknown) => e,
  );

  expect(failure).toBeInstanceOf(ApiFailure);
  expect(failure).toMatchObject({
    status: 422,
    code: 'reading_implausible',
    fields: { systolic_mmhg: 'not_above_diastolic' },
    requestId: 'req-1',
  });
});

test('an HTML 502 becomes ApiFailure and a GET is retried', async () => {
  const fetchImpl = jest
    .fn()
    .mockResolvedValueOnce(html(502))
    .mockResolvedValueOnce(json(200, { ok: true }));
  const client = new ApiClient('https://api.test', () => 'en', fetchImpl);

  await expect(run(client.request('GET', '/v1/things', identity))).resolves.toEqual({ ok: true });
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

test('a write is never retried by the client', async () => {
  const fetchImpl = jest.fn(async () => html(503));
  const client = new ApiClient('https://api.test', () => 'en', fetchImpl);

  const failure = await run(client.request('POST', '/v1/things', identity, { body: {} })).catch(
    (e: unknown) => e,
  );

  expect(failure).toMatchObject({ status: 503, code: 'unknown' });
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test('a network failure on GET is retried up to three attempts', async () => {
  const fetchImpl = jest.fn(async () => {
    throw new TypeError('Network request failed');
  });
  const client = new ApiClient('https://api.test', () => 'en', fetchImpl);

  await expect(run(client.request('GET', '/v1/things', identity))).rejects.toBeInstanceOf(
    NetworkError,
  );
  expect(fetchImpl).toHaveBeenCalledTimes(3);
});

test('a GET that times out becomes a NetworkError and is retried', async () => {
  const fetchImpl = jest.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  );
  const client = new ApiClient('https://api.test', () => 'en', fetchImpl as never);

  await expect(run(client.request('GET', '/v1/slow', identity))).rejects.toBeInstanceOf(
    NetworkError,
  );
  expect(fetchImpl).toHaveBeenCalledTimes(3);
});

test('a 4xx GET is not retried', async () => {
  const fetchImpl = jest.fn(async () => json(404, { error: { code: 'not_found' } }));
  const client = new ApiClient('https://api.test', () => 'en', fetchImpl);

  await expect(run(client.request('GET', '/v1/missing', identity))).rejects.toMatchObject({
    status: 404,
    code: 'not_found',
  });
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test("the caller's signal cancels the request and any retry", async () => {
  const controller = new AbortController();
  const fetchImpl = jest.fn(async () => {
    controller.abort(new Error('cancelled by caller'));
    throw new TypeError('Network request failed');
  });
  const client = new ApiClient('https://api.test', () => 'en', fetchImpl);

  await expect(
    run(client.request('GET', '/v1/things', identity, { signal: controller.signal })),
  ).rejects.toThrow('cancelled by caller');
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});
