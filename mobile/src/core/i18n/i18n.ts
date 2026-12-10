// Hermes may lack Intl.PluralRules; without it Arabic plurals fall back to the wrong form.
import './intl-polyfills';

import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

import ar from './ar.json';
import en from './en.json';
import { toLanguage, type Language } from './language';
import { startupLanguage } from './language-setting';

const resources = {
  ar: { translation: ar },
  en: { translation: en },
} as const;

const i18n = createInstance();

void i18n.use(initReactI18next).init({
  resources,
  lng: startupLanguage(getLocales()),
  fallbackLng: 'ar',
  interpolation: { escapeValue: false },
  initAsync: false,
});

export function currentLanguage(): Language {
  return toLanguage(i18n.language);
}

export default i18n;
