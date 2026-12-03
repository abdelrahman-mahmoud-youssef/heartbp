import type { AccountStore, DeviceAccount } from './session';

const KEY = 'heartbp.linkedBrowser';

type Stored = {
  secret: string;
  patientId: string;
  refreshToken: string | null;
  refreshExpiresAt: string | null;
};

let keep = false;

// localStorage survives closing the browser; sessionStorage ends with the tab.
export function rememberDevice(value: boolean): void {
  keep = value;
}

// Only what reaches the account is kept: the device secret, the account id and the refresh token.
// The access token stays in memory, and no patient data is ever written to the browser.
export class DeviceAccountStore implements AccountStore {
  async load(): Promise<DeviceAccount | null> {
    for (const storage of [localStorage, sessionStorage]) {
      const raw = storage.getItem(KEY);
      if (raw == null) continue;
      keep = storage === localStorage;
      const s = JSON.parse(raw) as Stored;
      return {
        secret: s.secret,
        patientId: s.patientId,
        tokens:
          s.refreshToken == null || s.refreshExpiresAt == null
            ? null
            : {
                patientId: s.patientId,
                accessToken: '',
                accessExpiresAt: new Date(0).toISOString(),
                refreshToken: s.refreshToken,
                refreshExpiresAt: s.refreshExpiresAt,
              },
      };
    }
    return null;
  }

  async save(account: DeviceAccount): Promise<void> {
    const stored: Stored = {
      secret: account.secret,
      patientId: account.patientId as string,
      refreshToken: account.tokens?.refreshToken ?? null,
      refreshExpiresAt: account.tokens?.refreshExpiresAt ?? null,
    };
    (keep ? sessionStorage : localStorage).removeItem(KEY);
    (keep ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(stored));
  }

  async clear(): Promise<void> {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
  }
}
