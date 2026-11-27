import * as SecureStore from 'expo-secure-store';

import { ApiClient, ApiFailure, ApiFormatError } from './api-client';

type Method = Parameters<ApiClient['request']>[0];

export type SessionTokens = {
  patientId: string;
  accessToken: string;
  accessExpiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
};

export interface TokenStore {
  load(): Promise<SessionTokens | null>;
  save(tokens: SessionTokens): Promise<void>;
  clear(): Promise<void>;
}

export class SignedOutError extends Error {
  constructor() {
    super('the session has ended');
    this.name = 'SignedOutError';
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

const REFRESH_PATH = '/v1/auth/refresh';

export class SessionManager {
  private tokens: SessionTokens | null = null;
  private generation = 0;
  private pendingRefresh: Promise<SessionTokens> | undefined;
  private expiredListener: () => void = () => undefined;

  constructor(
    private readonly api: ApiClient,
    private readonly store: TokenStore,
  ) {}

  async load(): Promise<boolean> {
    this.tokens = await this.store.load();
    return this.tokens != null;
  }

  async begin(tokens: SessionTokens): Promise<void> {
    this.generation += 1;
    await this.store.save(tokens);
    this.tokens = tokens;
  }

  async end(): Promise<void> {
    this.generation += 1;
    this.tokens = null;
    this.pendingRefresh = undefined;
    await this.store.clear();
  }

  onExpired(listener: () => void): void {
    this.expiredListener = listener;
  }

  async request<T>(
    method: Method,
    path: string,
    decode: (body: unknown) => T,
    options: { body?: unknown; signal?: AbortSignal } = {},
  ): Promise<T> {
    const used = this.current();
    try {
      return await this.api.request(method, path, decode, { ...options, token: used.accessToken });
    } catch (error) {
      if (!(error instanceof ApiFailure && error.status === 401)) throw error;
      const fresh = await this.refreshAfter(used);
      return this.api.request(method, path, decode, { ...options, token: fresh.accessToken });
    }
  }

  private current(): SessionTokens {
    if (this.tokens == null) throw new SignedOutError();
    return this.tokens;
  }

  // The server revokes every session of a family when a rotated refresh token is presented again.
  private refreshAfter(used: SessionTokens): Promise<SessionTokens> {
    const current = this.current();
    if (current.refreshToken !== used.refreshToken) return Promise.resolve(current);
    this.pendingRefresh ??= this.refresh(current).finally(() => {
      this.pendingRefresh = undefined;
    });
    return this.pendingRefresh;
  }

  // A response that arrives after sign-out must not bring the ended session back.
  private async refresh(current: SessionTokens): Promise<SessionTokens> {
    const generation = this.generation;
    let fresh: SessionTokens;
    try {
      fresh = await this.api.request('POST', REFRESH_PATH, decodeSession(REFRESH_PATH), {
        body: { refresh_token: current.refreshToken },
      });
    } catch (error) {
      if (generation !== this.generation) throw new SignedOutError();
      if (error instanceof ApiFailure && (error.status === 401 || error.status === 403)) {
        this.tokens = null;
        await this.store.clear();
        this.expiredListener();
        throw new SignedOutError();
      }
      throw error;
    }
    if (generation !== this.generation) throw new SignedOutError();
    await this.store.save(fresh);
    this.tokens = fresh;
    return fresh;
  }
}

const TOKENS_KEY = 'heartbp.session';

export class SecureTokenStore implements TokenStore {
  async load(): Promise<SessionTokens | null> {
    const raw = await SecureStore.getItemAsync(TOKENS_KEY);
    if (raw == null) return null;
    try {
      return decodeSession(TOKENS_KEY)(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  async save(tokens: SessionTokens): Promise<void> {
    await SecureStore.setItemAsync(TOKENS_KEY, JSON.stringify(toStored(tokens)), {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  }

  async clear(): Promise<void> {
    await SecureStore.deleteItemAsync(TOKENS_KEY);
  }
}

function toStored(t: SessionTokens) {
  return {
    patient_id: t.patientId,
    access_token: t.accessToken,
    access_expires_at: t.accessExpiresAt,
    refresh_token: t.refreshToken,
    refresh_expires_at: t.refreshExpiresAt,
  };
}
