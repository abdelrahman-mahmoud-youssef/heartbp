import { fakeServer, json, type Call } from '../../../test/fakes/fake-server';
import { MemoryAccountStore, registered } from '../../../test/fakes/memory-account-store';
import { ApiFailure, NetworkError } from './api-client';
import {
  createDeviceSecret,
  SessionEndedError,
  SessionManager,
  type SessionTokens,
} from './session';

function tokens(n: number, patientId = 'patient-1'): SessionTokens {
  return {
    patientId,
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
const offline = () => {
  throw new TypeError('Network request failed');
};
const paths = (calls: Call[]) => calls.map((c) => c.path);

let secrets = 0;
const nextSecret = () => `secret-${++secrets}`;

function manager(
  handle: (call: Call) => Response | Promise<Response>,
  store = new MemoryAccountStore(),
) {
  const { api, calls } = fakeServer(handle);
  return { calls, store, session: new SessionManager(api, store, nextSecret) };
}

beforeEach(() => {
  secrets = 0;
});

test('a device secret has 256 random bits in URL-safe base64', () => {
  const secret = createDeviceSecret();

  expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(createDeviceSecret()).not.toBe(secret);
});

test('the first open stores a new secret before anything reaches the server', async () => {
  const { calls, store, session } = manager(() => json(200, {}));

  await session.load();

  expect(store.account).toEqual({ secret: 'secret-1', patientId: null, tokens: null });
  expect(calls).toEqual([]);
});

test('online on the first open, the first request registers the device and then runs', async () => {
  const { calls, store, session } = manager(({ path, auth }) => {
    if (path === '/v1/auth/device/register') return json(200, wire(tokens(1)));
    return auth === 'Bearer access-1' ? json(200, { ok: true }) : json(401, {});
  });
  await session.load();

  await expect(session.request('POST', '/v1/sync/push', ok, { body: {} })).resolves.toEqual({
    ok: true,
  });

  expect(paths(calls)).toEqual(['/v1/auth/device/register', '/v1/sync/push']);
  expect(calls[0].body).toEqual({ device_secret: 'secret-1', kind: 'ios' });
  expect(calls[0].auth).toBeNull();
  expect(store.account).toEqual({ secret: 'secret-1', patientId: 'patient-1', tokens: tokens(1) });
});

test('offline on the first open, the secret is kept and registration waits for the network', async () => {
  let online = false;
  const { calls, store, session } = manager(({ path }) => {
    if (!online) return offline();
    return path === '/v1/auth/device/register' ? json(200, wire(tokens(1))) : json(200, {});
  });
  await session.load();

  await expect(session.request('POST', '/v1/sync/push', ok, { body: {} })).rejects.toBeInstanceOf(
    NetworkError,
  );
  expect(store.account).toEqual({ secret: 'secret-1', patientId: null, tokens: null });

  online = true;
  await session.request('POST', '/v1/sync/push', ok, { body: {} });

  expect(paths(calls)).toEqual([
    '/v1/auth/device/register',
    '/v1/auth/device/register',
    '/v1/sync/push',
  ]);
  expect(calls[1].body).toEqual({ device_secret: 'secret-1', kind: 'ios' });
  expect(store.account?.patientId).toBe('patient-1');
});

test('requests made together while unregistered share one register', async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const { calls, session } = manager(async ({ path }) => {
    if (path === '/v1/auth/device/register') {
      await gate;
      return json(200, wire(tokens(1)));
    }
    return json(200, {});
  });

  const requests = [1, 2, 3].map(() => session.request('GET', '/v1/sync/pull', ok));
  await new Promise((resolve) => setTimeout(resolve, 0));
  release();
  await Promise.all(requests);

  expect(calls.filter((c) => c.path === '/v1/auth/device/register')).toHaveLength(1);
  expect(secrets).toBe(1);
});

test('a register whose response was lost is repeated with the same secret', async () => {
  let attempt = 0;
  const { calls, session } = manager(({ path }) => {
    if (path !== '/v1/auth/device/register') return json(200, {});
    attempt += 1;
    return attempt === 1 ? offline() : json(200, wire(tokens(1)));
  });

  await expect(session.request('GET', '/v1/sync/pull', ok)).rejects.toBeInstanceOf(NetworkError);
  await session.request('GET', '/v1/sync/pull', ok);

  const registers = calls.filter((c) => c.path === '/v1/auth/device/register');
  expect(registers.map((c) => c.body)).toEqual([
    { device_secret: 'secret-1', kind: 'ios' },
    { device_secret: 'secret-1', kind: 'ios' },
  ]);
});

test('a 401 refreshes once and retries with the new access token', async () => {
  const { calls, store, session } = manager(
    ({ path, auth }) => {
      if (path === '/v1/auth/refresh') return json(200, wire(tokens(2)));
      return auth === 'Bearer access-2' ? json(200, { ok: true }) : json(401, {});
    },
    registered(tokens(1)),
  );

  await expect(session.request('GET', '/v1/sync/pull', ok)).resolves.toEqual({ ok: true });

  expect(paths(calls)).toEqual(['/v1/sync/pull', '/v1/auth/refresh', '/v1/sync/pull']);
  expect(calls[1].body).toEqual({ refresh_token: 'refresh-1' });
  expect(store.account?.tokens).toEqual(tokens(2));
});

test('concurrent 401s share one refresh', async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const { calls, session } = manager(
    async ({ path, auth }) => {
      if (path === '/v1/auth/refresh') {
        await gate;
        return json(200, wire(tokens(2)));
      }
      return auth === 'Bearer access-2' ? json(200, {}) : json(401, {});
    },
    registered(tokens(1)),
  );

  const requests = [1, 2, 3].map(() => session.request('GET', '/v1/sync/pull', ok));
  await new Promise((resolve) => setTimeout(resolve, 0));
  release();
  await Promise.all(requests);

  expect(calls.filter((c) => c.path === '/v1/auth/refresh')).toHaveLength(1);
});

test('a 401 on a request sent before a refresh finished never refreshes the rotated token', async () => {
  const { calls, session } = manager(
    ({ path, auth }) => {
      if (path === '/v1/auth/refresh') return json(200, wire(tokens(2)));
      if (path === '/slow' && auth === 'Bearer access-1') return json(401, {});
      return auth === 'Bearer access-2' ? json(200, {}) : json(401, {});
    },
    registered(tokens(1)),
  );

  await session.request('GET', '/v1/sync/pull', ok);
  await session.request('GET', '/slow', ok);

  expect(calls.filter((c) => c.path === '/v1/auth/refresh')).toHaveLength(1);
});

test('after months away an expired refresh token is replaced through the device secret', async () => {
  const { calls, store, session } = manager(
    ({ path, auth }) => {
      if (path === '/v1/auth/refresh') return json(401, { error: { code: 'refresh_invalid' } });
      if (path === '/v1/auth/device/session') return json(200, wire(tokens(2)));
      return auth === 'Bearer access-2' ? json(200, { ok: true }) : json(401, {});
    },
    registered(tokens(1)),
  );

  await expect(session.request('GET', '/v1/sync/pull', ok)).resolves.toEqual({ ok: true });

  expect(paths(calls)).toEqual([
    '/v1/sync/pull',
    '/v1/auth/refresh',
    '/v1/auth/device/session',
    '/v1/sync/pull',
  ]);
  expect(calls[2].body).toEqual({ patient_id: 'patient-1', device_secret: 'device-secret-1' });
  expect(store.account).toEqual({
    secret: 'device-secret-1',
    patientId: 'patient-1',
    tokens: tokens(2),
  });
});

test('an account the server no longer knows keeps every local copy and reports the failure', async () => {
  const { calls, store, session } = manager(
    ({ path }) => {
      if (path === '/v1/auth/refresh') return json(401, { error: { code: 'refresh_invalid' } });
      if (path === '/v1/auth/device/session')
        return json(401, { error: { code: 'device_unknown' } });
      return json(401, {});
    },
    registered(tokens(1)),
  );

  const failure = await session.request('GET', '/v1/sync/pull', ok).catch((e: unknown) => e);

  expect(failure).toBeInstanceOf(ApiFailure);
  expect((failure as ApiFailure).code).toBe('device_unknown');
  expect(store.account).toEqual({
    secret: 'device-secret-1',
    patientId: 'patient-1',
    tokens: null,
  });

  await session.request('GET', '/v1/sync/pull', ok).catch(() => undefined);
  expect(paths(calls).slice(-1)).toEqual(['/v1/auth/device/session']);
});

test('a network failure during refresh keeps the session', async () => {
  const { store, session } = manager(
    ({ path }) => {
      if (path === '/v1/auth/refresh') return offline();
      return json(401, {});
    },
    registered(tokens(1)),
  );

  await expect(session.request('POST', '/v1/sync/push', ok, { body: {} })).rejects.toBeInstanceOf(
    NetworkError,
  );
  expect(store.account?.tokens).toEqual(tokens(1));
});

test('a register that returns after the data was deleted does not bring the account back', async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const { store, session } = manager(async ({ path }) => {
    if (path === '/v1/auth/device/register') {
      await gate;
      return json(200, wire(tokens(1)));
    }
    return json(200, {});
  });
  await session.load();

  const request = session.request('GET', '/v1/sync/pull', ok);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await session.forget();
  release();

  await expect(request).rejects.toBeInstanceOf(SessionEndedError);
  expect(store.account).toBeNull();
});

test('after the data is deleted the next request starts a new account with a new secret', async () => {
  const { calls, store, session } = manager(
    ({ path }) =>
      path === '/v1/auth/device/register' ? json(200, wire(tokens(5, 'patient-2'))) : json(200, {}),
    registered(tokens(1)),
  );
  await session.load();

  await session.forget();
  expect(store.account).toBeNull();
  await session.request('GET', '/v1/sync/pull', ok);

  expect(calls[0]).toMatchObject({
    path: '/v1/auth/device/register',
    body: { device_secret: 'secret-1', kind: 'ios' },
  });
  expect(store.account).toEqual({
    secret: 'secret-1',
    patientId: 'patient-2',
    tokens: tokens(5, 'patient-2'),
  });
});

test('whether the device has an account waits for a register in flight', async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const { session } = manager(async () => {
    await gate;
    return json(200, wire(tokens(1)));
  });

  expect(await session.hasAccount()).toBe(false);
  void session.request('GET', '/v1/sync/pull', ok).catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const answer = session.hasAccount();
  release();

  expect(await answer).toBe(true);
});

test('linking makes a new secret and returns the linked account without adopting it', async () => {
  const { calls, store, session } = manager(
    ({ path }) =>
      path === '/v1/auth/link' ? json(200, wire(tokens(7, 'patient-9'))) : json(200, {}),
    registered(tokens(1)),
  );
  await session.load();

  const linked = await session.linkTo('abcd-efgh');

  expect(calls[0]).toMatchObject({
    path: '/v1/auth/link',
    auth: null,
    body: { code: 'abcd-efgh', device_secret: 'secret-1', kind: 'ios' },
  });
  expect(linked).toEqual({
    secret: 'secret-1',
    patientId: 'patient-9',
    tokens: tokens(7, 'patient-9'),
  });
  expect(store.account?.patientId).toBe('patient-1');
});

test('after replace, requests use the linked account and a refresh in flight cannot undo it', async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const { calls, store, session } = manager(
    async ({ path, auth }) => {
      if (path === '/v1/auth/refresh') {
        await gate;
        return json(200, wire(tokens(2)));
      }
      return auth === 'Bearer access-7' ? json(200, {}) : json(401, {});
    },
    registered(tokens(1)),
  );
  const linked = { secret: 'secret-9', patientId: 'patient-9', tokens: tokens(7, 'patient-9') };

  const old = session.request('GET', '/old', ok).catch((e: unknown) => e);
  await new Promise((resolve) => setTimeout(resolve, 0));
  session.suspend();
  await session.replace(linked);
  release();

  expect(await old).toBeInstanceOf(SessionEndedError);
  await session.request('GET', '/v1/sync/pull', ok);
  expect(calls.at(-1)).toMatchObject({ path: '/v1/sync/pull', auth: 'Bearer access-7' });
  expect(store.account).toEqual(linked);
});
