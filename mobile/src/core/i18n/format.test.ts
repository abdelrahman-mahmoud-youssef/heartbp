import ar from './ar.json';
import en from './en.json';
import {
  formatDate,
  formatDayMonth,
  formatNumber,
  formatTime,
  formatWeekdayShort,
  westernDigits,
} from './format';

const easternDigit = /[٠-٩۰-۹]/;

test.each([
  ['08:00', 'ar', '8:00 ص'],
  ['20:30', 'ar', '8:30 م'],
  ['08:00', 'en', '8:00 AM'],
  ['20:30', 'en', '8:30 PM'],
  ['00:05', 'en', '12:05 AM'],
] as const)('%s in %s is %s', (time, language, expected) => {
  expect(formatTime(time, language).replace(/\s/g, ' ')).toBe(expected);
});

test.each(['ar', 'en'] as const)('dates and numbers in %s use Western digits', (language) => {
  const date = formatDate('2026-11-27', language);
  expect(date).toMatch(/27/);
  expect(date).toMatch(/2026/);
  expect(date).not.toMatch(easternDigit);
  expect(formatNumber(1234.5, language)).not.toMatch(easternDigit);
  expect(formatNumber(1234.5, language)).toMatch(/1.?234/);
});

test.each(['ar', 'en'] as const)('short chart dates in %s use Western digits', (language) => {
  expect(formatDayMonth('2026-11-27', language)).toMatch(/27/);
  expect(formatDayMonth('2026-11-27', language)).not.toMatch(easternDigit);
  expect(formatWeekdayShort('2026-11-27', language)).not.toBe('');
});

test('Arabic-Indic and Extended Arabic-Indic digits become Western', () => {
  expect(westernDigits('٠١٢٣٤٥٦٧٨٩ ۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789 0123456789');
});

test('no translation contains Arabic-Indic digits', () => {
  expect(JSON.stringify(ar)).not.toMatch(easternDigit);
  expect(JSON.stringify(en)).not.toMatch(easternDigit);
});
