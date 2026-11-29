import { readSetting, settingsStorage, type SettingsStorage } from '@/core/settings';

import { resolveLanguage, type Language } from './language';

const KEY = 'heartbp.language';

// The patient's own choice wins over the device language (heartbp-mobile-architecture).
export function storedLanguage(storage: SettingsStorage = settingsStorage): Language | null {
  const value = readSetting(storage, KEY);
  return value === 'ar' || value === 'en' ? value : null;
}

export function startupLanguage(
  locales: readonly { languageCode: string | null }[],
  storage: SettingsStorage = settingsStorage,
): Language {
  return storedLanguage(storage) ?? resolveLanguage(locales);
}

export function storeLanguage(language: Language, storage: SettingsStorage = settingsStorage) {
  storage.setItemSync(KEY, language);
}
