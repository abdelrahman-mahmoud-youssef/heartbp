import { getRandomBytes } from 'expo-crypto';
import { Platform } from 'react-native';

import { ApiClient, ApiFailure, ApiFormatError } from './api-client';

type Method = Parameters<ApiClient['request']>[0];

export type SessionTokens = {
  patientId: string;
  accessToken: string;
  accessExpiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
};

export type DeviceAccount = {
  secret: string;
  patientId: string | null;
  tokens: SessionTokens | null;
};

export interface AccountStore {
  load(): Promise<DeviceAccount | null>;
  save(account: DeviceAccount): Promise<void>;
  clear(): Promise<void>;
}

export class SessionEndedError extends Error {
  constructor() {
    super('the device account was reset');
    this.name = 'SessionEndedError';
  }
}

// A browser never makes an account of its own: it only joins one with a link code.
export class NotLinkedError extends SessionEndedError {
  constructor() {
    super();
    this.name = 'NotLinkedError';
  }
}

export function decodeSession(path: string) {
  return (body: unknown): SessionTokens => {
    const b = body as Record<string, unknown> | undefined;
    const fields = [
      'patient_id',
      'access_token',
      'access_expires_at',
      'refresh_token',
      'refresh_expires_at',
    ] as const;
    if (b == null || fields.some((f) => typeof b[f] !== 'string')) {
      throw new ApiFormatError(path);
    }
    return {
      patientId: b.patient_id as string,
      accessToken: b.access_token as string,
      accessExpiresAt: b.access_expires_at as string,
      refreshToken: b.refresh_token as string,
      refreshExpiresAt: b.refresh_expires_at as string,
    };
  };
}

export type DeviceKind = 'ios' | 'android' | 'web';

export const deviceKind = (): DeviceKind =>
  Platform.OS === 'ios' || Platform.OS === 'web' ? Platform.OS : 'android';

export function createDeviceSecret(): string {
  const binary = String.fromCharCode(...getRandomBytes(32));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const REGISTER_PATH = '/v1/auth/device/register';
const LINK_PATH = '/v1/auth/link';
const SESSION_PATH = '/v1/auth/device/session';
const REFRESH_PATH = '/v1/auth/refresh';

export class SessionManager {
  private account: DeviceAccount | null = null;
  private loading: Promise<DeviceAccount> | undefined;
  private pending: Promise<SessionTokens> | undefined;
  private writes: Promise<void> = Promise.resolve();
  private generation = 0;
  private lostListener: () => void = () => undefined;

  constructor(
    private readonly api: ApiClient,
    private readonly store: AccountStore,
    private readonly newSecret: () => string = createDeviceSecret,
    private readonly canRegister = true,
  ) {}

  async isLinked(): Promise<boolean> {
    return this.current().then(
      () => true,
      (error: unknown) => {
        if (error instanceof NotLinkedError) return false;
        throw error;
      },
    );
  }

  // The server no longer knows this device: it was removed from another device or the account was deleted.
  onAccountLost(listener: () => void): void {
    this.lostListener = listener;
  }

  async load(): Promise<void> {
    await this.current();
  }

  // A register still in flight may be about to create the account, so it is waited for.
  async hasAccount(): Promise<boolean> {
    await this.pending?.catch(() => undefined);
    return (await this.current()).patientId != null;
  }

  // Nothing is adopted here: the caller wipes the old copy first, then calls replace().
  async linkTo(code: string): Promise<DeviceAccount> {
    const secret = this.newSecret();
    const tokens = await this.api.request('POST', LINK_PATH, decodeSession(LINK_PATH), {
      body: { code, device_secret: secret, kind: deviceKind() },
    });
    return { secret, patientId: tokens.patientId, tokens };
  }

  // A browser starts its own account only when the patient asks; a phone registers on first use.
  async createAccount(): Promise<DeviceAccount> {
    const secret = this.newSecret();
    const tokens = await this.api.request('POST', REGISTER_PATH, decodeSession(REGISTER_PATH), {
      body: { device_secret: secret, kind: deviceKind() },
    });
    return { secret, patientId: tokens.patientId, tokens };
  }

  // Requests in flight for the old account end here; the stored account stays until replace().
  suspend(): void {
    this.generation += 1;
    this.account = null;
    this.loading = undefined;
    this.pending = undefined;
  }

  async replace(account: DeviceAccount): Promise<void> {
    this.suspend();
    this.account = account;
    await this.write(account);
  }

  async forget(): Promise<void> {
    this.suspend();
    await this.write(null);
  }

  async request<T>(
    method: Method,
    path: string,
    decode: (body: unknown) => T,
    options: { body?: unknown; signal?: AbortSignal } = {},
  ): Promise<T> {
    return this.withAccessToken((token) =>
      this.api.request(method, path, decode, { ...options, token }),
    );
  }

  // For calls the ApiClient cannot make, such as a streamed response: a 401 renews the token once.
  async withAccessToken<T>(run: (token: string) => Promise<T>): Promise<T> {
    const used = await this.tokens();
    try {
      return await run(used.accessToken);
    } catch (error) {
      if (!(error instanceof ApiFailure && error.status === 401)) throw error;
      const fresh = await this.renew(used);
      return run(fresh.accessToken);
    }
  }

  // The secret is stored before any request, so a register whose response was lost is simply repeated.
  private current(): Promise<DeviceAccount> {
    if (this.account != null) return Promise.resolve(this.account);
    this.loading ??= this.loadOrCreate();
    return this.loading;
  }

  private async loadOrCreate(): Promise<DeviceAccount> {
    const generation = this.generation;
    try {
      let account = await this.store.load();
      if (generation !== this.generation) throw new SessionEndedError();
      if (account == null) {
        if (!this.canRegister) throw new NotLinkedError();
        account = { secret: this.newSecret(), patientId: null, tokens: null };
        await this.write(account);
      }
      if (generation !== this.generation) throw new SessionEndedError();
      this.account = account;
      return account;
    } finally {
      if (generation === this.generation) this.loading = undefined;
    }
  }

  private async tokens(): Promise<SessionTokens> {
    const account = await this.current();
    return account.tokens ?? this.once(() => this.signIn());
  }

  // The server revokes every session of a family when a rotated refresh token is presented again.
  private async renew(used: SessionTokens): Promise<SessionTokens> {
    const account = await this.current();
    const tokens = account.tokens;
    if (tokens != null && tokens.refreshToken !== used.refreshToken) return tokens;
    return this.once(() => (tokens == null ? this.signIn() : this.refresh(account, tokens)));
  }

  private once(run: () => Promise<SessionTokens>): Promise<SessionTokens> {
    if (this.pending != null) return this.pending;
    const pending = run().finally(() => {
      if (this.pending === pending) this.pending = undefined;
    });
    this.pending = pending;
    return pending;
  }

  // An expired or revoked refresh token is replaced by a session from the device secret.
  private async refresh(account: DeviceAccount, tokens: SessionTokens): Promise<SessionTokens> {
    const generation = this.generation;
    try {
      const fresh = await this.api.request('POST', REFRESH_PATH, decodeSession(REFRESH_PATH), {
        body: { refresh_token: tokens.refreshToken },
      });
      return await this.adopt(generation, account, fresh);
    } catch (error) {
      if (generation !== this.generation) throw new SessionEndedError();
      if (!(error instanceof ApiFailure && (error.status === 401 || error.status === 403))) {
        throw error;
      }
    }
    const withoutTokens = { ...account, tokens: null };
    this.account = withoutTokens;
    await this.write(withoutTokens);
    return this.signIn();
  }

  private async signIn(): Promise<SessionTokens> {
    const generation = this.generation;
    const account = await this.current();
    try {
      const fresh =
        account.patientId == null
          ? await this.api.request('POST', REGISTER_PATH, decodeSession(REGISTER_PATH), {
              body: { device_secret: account.secret, kind: deviceKind() },
            })
          : await this.api.request('POST', SESSION_PATH, decodeSession(SESSION_PATH), {
              body: { patient_id: account.patientId, device_secret: account.secret },
            });
      return await this.adopt(generation, account, fresh);
    } catch (error) {
      if (generation !== this.generation) throw new SessionEndedError();
      if (error instanceof ApiFailure && error.code === 'device_unknown') this.lostListener();
      throw error;
    }
  }

  // A response that arrives after the account was reset must not bring it back.
  private async adopt(
    generation: number,
    account: DeviceAccount,
    fresh: SessionTokens,
  ): Promise<SessionTokens> {
    if (generation !== this.generation) throw new SessionEndedError();
    const updated = { secret: account.secret, patientId: fresh.patientId, tokens: fresh };
    this.account = updated;
    await this.write(updated);
    return fresh;
  }

  // Writes run in order, so a reset's clear can never be overtaken by an earlier save.
  private write(account: DeviceAccount | null): Promise<void> {
    const next = this.writes.then(() =>
      account == null ? this.store.clear() : this.store.save(account),
    );
    this.writes = next.catch(() => undefined);
    return next;
  }
}
