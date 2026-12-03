import { chooseLanguage } from './choose-language';
import { applyLayoutDirection } from './direction.web';

test('Arabic sets dir="rtl" and lang="ar" on the page, English sets them back, and nothing reloads', () => {
  expect(applyLayoutDirection('ar')).toBe('applied');
  expect(document.documentElement.dir).toBe('rtl');
  expect(document.documentElement.lang).toBe('ar');

  expect(applyLayoutDirection('en')).toBe('applied');
  expect(document.documentElement.dir).toBe('ltr');
  expect(document.documentElement.lang).toBe('en');
});

test('choosing a language switches the page direction and remembers the choice', () => {
  localStorage.clear();

  chooseLanguage('ar');
  expect(document.documentElement.dir).toBe('rtl');
  expect(localStorage.getItem('heartbp.language')).toBe('ar');

  chooseLanguage('en');
  expect(document.documentElement.dir).toBe('ltr');
});
