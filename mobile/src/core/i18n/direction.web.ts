import type { Language } from './language';

export type { DirectionDeps } from './direction';

// Native RTL forcing does nothing in a browser; the html element's dir and lang drive the layout.
export function applyLayoutDirection(language: Language): 'applied' {
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  return 'applied';
}
