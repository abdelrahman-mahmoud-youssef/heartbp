import * as SecureStore from 'expo-secure-store';

import type { AccountStore, DeviceAccount } from './session';

export function rememberDevice(_keep: boolean): void {}

const ACCOUNT_KEY = 'heartbp.deviceAccount';

export class DeviceAccountStore implements AccountStore {
  async load(): Promise<DeviceAccount | null> {
    const raw = await SecureStore.getItemAsync(ACCOUNT_KEY);
    return raw == null ? null : (JSON.parse(raw) as DeviceAccount);
  }

  async save(account: DeviceAccount): Promise<void> {
    await SecureStore.setItemAsync(ACCOUNT_KEY, JSON.stringify(account), {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  }

  async clear(): Promise<void> {
    await SecureStore.deleteItemAsync(ACCOUNT_KEY);
  }
}
