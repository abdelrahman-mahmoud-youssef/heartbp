import Storage from 'expo-sqlite/kv-store';

export type SettingsStorage = {
  getItemSync(key: string): string | null;
  setItemSync(key: string, value: string): void;
  removeItemSync(key: string): unknown;
};

export const settingsStorage: SettingsStorage = Storage;

// A setting that cannot be read counts as unset; reading one must never block a screen.
export function readSetting(storage: SettingsStorage, key: string): string | null {
  try {
    return storage.getItemSync(key);
  } catch {
    return null;
  }
}
