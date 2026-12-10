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
import i18n from './i18n';
import { isolateLtr } from './isolate';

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

test.each([
  ['2026-01-05', 'يناير'],
  ['2026-02-05', 'فبراير'],
  ['2026-05-05', 'مايو'],
  ['2026-09-05', 'سبتمبر'],
  ['2026-12-05', 'ديسمبر'],
])('%s in Arabic uses the Egyptian month %s', (date, month) => {
  expect(formatDate(date, 'ar')).toContain(month);
});

test('a reading inside an Arabic sentence stays one left-to-right run', () => {
  const value = isolateLtr('142/91');
  const text = i18n.getFixedT('ar')('readings.averageValue', { systolic: 142, diastolic: 91 });
  expect(text).toBe('142/91\u00a0مم\u00a0زئبق');
  expect(value).toBe('\u2066142/91\u2069');
  expect(`${value} مم زئبق`).toMatch(/^\u2066[\d/]+\u2069 مم زئبق$/);
});
