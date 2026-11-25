export type Language = 'ar' | 'en';

export function toLanguage(code: string | null | undefined): Language {
  return code === 'en' ? 'en' : 'ar';
}

export function resolveLanguage(locales: readonly { languageCode: string | null }[]): Language {
  return toLanguage(locales[0]?.languageCode);
}
