import { fakeServer, json } from '../../../test/fakes/fake-server';
import { NetworkError } from './api-client';
import { SessionManager, SignedOutError, type SessionTokens, type TokenStore } from './session';

class MemoryTokenStore implements TokenStore {
  constructor(public tokens: SessionTokens | null = null) {}
  async load() {
    return this.tokens;
  }
  async save(tokens: SessionTokens) {
    this.tokens = tokens;
  }
  async clear() {
    this.tokens = null;
  }
}

function tokens(n: number): SessionTokens {
  return {
    patientId: 'patient-1',
    accessToken: `access-${n}`,
    accessExpiresAt: '2026-11-27T10:15:00Z',
    refreshToken: `refresh-${n}`,
    refreshExpiresAt: '2026-12-27T10:00:00Z',
  };
}

function wire(t: SessionTokens) {
  return {
    patient_id: t.patientId,
    access_token: t.accessToken,
    access_expires_at: t.accessExpiresAt,
    refresh_token: t.refreshToken,
    refresh_expires_at: t.refreshExpiresAt,
  };
}

const ok = (body: unknown) => body;

test('a 401 refreshes once and retries with the new access token', async () => {
  const { calls, api } = fakeServer(({ path, auth }) => {
    if (path === '/v1/auth/refresh') return json(200, wire(tokens(2)));
    return auth === 'Bearer access-2' ? json(200, { ok: true }) : json(401, {});
  });
  const store = new MemoryTokenStore(tokens(1));
  const session = new SessionManager(api, store);
  await session.load();

  await expect(session.request('GET', '/v1/sync/pull', ok)).resolves.toEqual({ ok: true });

  expect(calls.map((c) => c.path)).toEqual(['/v1/sync/pull', '/v1/auth/refresh', '/v1/sync/pull']);
  expect(calls[1].body).toEqual({ refresh_token: 'refresh-1' });
  expect(store.tokens).toEqual(tokens(2));
});

test('concurrent 401s share one refresh', async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const { calls, api } = fakeServer(async ({ path, auth }) => {
    if (path === '/v1/auth/refresh') {
      await gate;
      return json(200, wire(tokens(2)));
    }
    return auth === 'Bearer access-2' ? json(200, {}) : json(401, {});
  });
  const session = new SessionManager(api, new MemoryTokenStore(tokens(1)));
  await session.load();

  const requests = [1, 2, 3].map(() => session.request('GET', '/v1/sync/pull', ok));
  await new Promise((resolve) => setTimeout(resolve, 0));
  release();
  await Promise.all(requests);

  expect(calls.filter((c) => c.path === '/v1/auth/refresh')).toHaveLength(1);
});

test('a 401 on a request sent before a refresh finished never refreshes the rotated token', async () => {
  const { calls, api } = fakeServer(({ path, auth }) => {
    if (path === '/v1/auth/refresh') return json(200, wire(tokens(2)));
    if (path === '/slow' && auth === 'Bearer access-1') return json(401, {});
    return auth === 'Bearer access-2' ? json(200, {}) : json(401, {});
  });
  const session = new SessionManager(api, new MemoryTokenStore(tokens(1)));
  await session.load();

  await session.request('GET', '/v1/sync/pull', ok);
  await session.request('GET', '/slow', ok);

  expect(calls.filter((c) => c.path === '/v1/auth/refresh')).toHaveLength(1);
});

test('a 401 from refresh ends the session', async () => {
  const { api } = fakeServer(({ path }) =>
    path === '/v1/auth/refresh' ? json(401, { error: { code: 'refresh_invalid' } }) : json(401, {}),
  );
  const store = new MemoryTokenStore(tokens(1));
  const session = new SessionManager(api, store);
  const expired = jest.fn();
  session.onExpired(expired);
  await session.load();

  await expect(session.request('GET', '/v1/sync/pull', ok)).rejects.toBeInstanceOf(SignedOutError);
  expect(expired).toHaveBeenCalledTimes(1);
  expect(store.tokens).toBeNull();
  await expect(session.request('GET', '/v1/sync/pull', ok)).rejects.toBeInstanceOf(SignedOutError);
});

test('a network failure during refresh keeps the session', async () => {
  const { api } = fakeServer(({ path }) => {
    if (path === '/v1/auth/refresh') throw new TypeError('Network request failed');
    return json(401, {});
  });
  const store = new MemoryTokenStore(tokens(1));
  const session = new SessionManager(api, store);
  const expired = jest.fn();
  session.onExpired(expired);
  await session.load();

  await expect(session.request('POST', '/v1/sync/push', ok, { body: {} })).rejects.toBeInstanceOf(
    NetworkError,
  );
  expect(expired).not.toHaveBeenCalled();
  expect(store.tokens).toEqual(tokens(1));
});

test('a refresh that returns after sign-out does not restore the session', async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const { api } = fakeServer(async ({ path }) => {
    if (path === '/v1/auth/refresh') {
      await gate;
      return json(200, wire(tokens(2)));
    }
    return json(401, {});
  });
  const store = new MemoryTokenStore(tokens(1));
  const session = new SessionManager(api, store);
  await session.load();

  const request = session.request('GET', '/v1/sync/pull', ok);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await session.end();
  release();

  await expect(request).rejects.toBeInstanceOf(SignedOutError);
  expect(store.tokens).toBeNull();
});

test('requests without a session fail without calling the server', async () => {
  const { calls, api } = fakeServer(() => json(200, {}));
  const session = new SessionManager(api, new MemoryTokenStore());
  await session.load();

  await expect(session.request('GET', '/v1/sync/pull', ok)).rejects.toBeInstanceOf(SignedOutError);
  expect(calls).toHaveLength(0);
});
