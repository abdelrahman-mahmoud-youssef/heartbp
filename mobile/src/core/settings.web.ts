import type { SettingsStorage } from './settings';

export type { SettingsStorage } from './settings';

export const settingsStorage: SettingsStorage = {
  getItemSync: (key) => localStorage.getItem(key),
  setItemSync: (key, value) => localStorage.setItem(key, value),
  removeItemSync: (key) => {
    localStorage.removeItem(key);
    return true;
  },
};

export function readSetting(storage: SettingsStorage, key: string): string | null {
  try {
    return storage.getItemSync(key);
  } catch {
    return null;
  }
}
