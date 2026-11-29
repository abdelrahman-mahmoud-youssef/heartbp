import { reloadAppAsync } from 'expo';
import Storage from 'expo-sqlite/kv-store';
import { I18nManager } from 'react-native';

import { settingsStorage, type SettingsStorage } from '@/core/settings';

import { applyLayoutDirection, type DirectionDeps } from './direction';
import i18n from './i18n';
import type { Language } from './language';
import { storeLanguage } from './language-setting';

const liveDirection: DirectionDeps = {
  i18nManager: I18nManager,
  storage: Storage,
  reload: reloadAppAsync,
};

// applyLayoutDirection sets forceRTL before it reloads, so the restarted app needs no second reload.
export function chooseLanguage(
  language: Language,
  {
    storage = settingsStorage,
    direction = liveDirection,
  }: {
    storage?: SettingsStorage;
    direction?: DirectionDeps;
  } = {},
) {
  storeLanguage(language, storage);
  void i18n.changeLanguage(language);
  return applyLayoutDirection(language, direction);
}
