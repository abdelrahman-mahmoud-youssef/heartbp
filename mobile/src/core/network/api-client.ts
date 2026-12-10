import type { Language } from '@/core/i18n/language';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

type RequestOptions = { body?: unknown; signal?: AbortSignal; token?: string };

const READ_TIMEOUT_MS = 20_000;
const WRITE_TIMEOUT_MS = 60_000;
const GET_ATTEMPTS = 3;
const RETRYABLE_STATUS = new Set([502, 503, 504]);

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly fields: Record<string, string>,
    readonly requestId: string | undefined,
  ) {
    super(`api ${status} ${code}`);
    this.name = 'ApiFailure';
  }

  static from(status: number, body: unknown): ApiFailure {
    const error = isRecord(body) && isRecord(body.error) ? body.error : undefined;
    return new ApiFailure(
      status,
      typeof error?.code === 'string' ? error.code : 'unknown',
      isStringRecord(error?.fields) ? error.fields : {},
      typeof error?.request_id === 'string' ? error.request_id : undefined,
    );
  }
}

// The message names the endpoint only: a payload can hold health data and messages reach logs.
export class ApiFormatError extends Error {
  constructor(readonly path: string) {
    super(`unexpected response shape from ${path}`);
    this.name = 'ApiFormatError';
  }
}

export class NetworkError extends Error {
  constructor(
    readonly path: string,
    options?: ErrorOptions,
  ) {
    super(`network error on ${path}`, options);
    this.name = 'NetworkError';
  }
}

// Browsers refuse fetch called as a method of another object ("Illegal invocation"), so it is wrapped.
export class ApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly language: () => Language,
    private readonly fetchImpl: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  async request<T>(
    method: Method,
    path: string,
    decode: (body: unknown) => T,
    { body, signal, token }: RequestOptions = {},
  ): Promise<T> {
    const attempts = method === 'GET' ? GET_ATTEMPTS : 1;
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.send(method, path, decode, body, signal, token);
      } catch (error) {
        if (attempt >= attempts || signal?.aborted || !isRetryable(error)) throw error;
        await delay(backoffMs(attempt), signal);
      }
    }
  }

  private async send<T>(
    method: Method,
    path: string,
    decode: (body: unknown) => T,
    body: unknown,
    signal: AbortSignal | undefined,
    token: string | undefined,
  ): Promise<T> {
    signal?.throwIfAborted();
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', abort);
    const timeout = setTimeout(abort, method === 'GET' ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS);
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'Accept-Language': this.language(),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      signal?.throwIfAborted();
      throw new NetworkError(path, { cause: error });
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
    const json = await readJson(res);
    if (!res.ok) throw ApiFailure.from(res.status, json);
    return decode(json);
  }
}

// A proxy can answer with an HTML error page, which must become an ApiFailure, not a parse error.
async function readJson(res: Response): Promise<unknown> {
  if (!res.headers.get('content-type')?.includes('application/json')) return undefined;
  try {
    return await res.json();
  } catch {
    return undefined;
  }
}

function isRetryable(error: unknown): boolean {
  return (
    error instanceof NetworkError ||
    (error instanceof ApiFailure && RETRYABLE_STATUS.has(error.status))
  );
}

function backoffMs(attempt: number): number {
  return 300 * 2 ** (attempt - 1) + Math.random() * 200;
}

function delay(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((v) => typeof v === 'string');
}
