import Storage from 'expo-sqlite/kv-store';

export type SettingsStorage = Pick<
  typeof Storage,
  'getItemSync' | 'setItemSync' | 'removeItemSync'
>;

export const settingsStorage: SettingsStorage = Storage;

// A setting that cannot be read counts as unset; reading one must never block a screen.
export function readSetting(storage: SettingsStorage, key: string): string | null {
  try {
    return storage.getItemSync(key);
  } catch {
    return null;
  }
}
