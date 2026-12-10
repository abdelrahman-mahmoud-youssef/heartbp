import ar from './ar.json';
import review from './clinical-review.json';
import en from './en.json';
import i18n from './i18n';
import { resolveLanguage } from './language';

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

function keys(value: object, prefix = ''): Set<string> {
  const out = new Set<string>();
  for (const [key, child] of Object.entries(value)) {
    const path = `${prefix}${key}`;
    if (typeof child === 'object' && child !== null) {
      keys(child, `${path}.`).forEach((k) => out.add(k));
    } else {
      out.add(path.replace(PLURAL_SUFFIX, ''));
    }
  }
  return out;
}

test('ar.json and en.json have the same keys, plural suffixes aside', () => {
  expect([...keys(en)].sort()).toEqual([...keys(ar)].sort());
});

test('no translation is empty', () => {
  const values = (value: object): string[] =>
    Object.values(value).flatMap((v) => (typeof v === 'object' ? values(v) : [v]));
  for (const text of [...values(ar), ...values(en)]) {
    expect(text.trim()).not.toBe('');
  }
});

test.each([
  [[{ languageCode: 'ar' }], 'ar'],
  [[{ languageCode: 'en' }], 'en'],
  [[{ languageCode: 'fr' }], 'ar'],
  [[{ languageCode: null }], 'ar'],
  [[], 'ar'],
] as const)('device locales %j resolve to %s', (locales, expected) => {
  expect(resolveLanguage(locales)).toBe(expected);
});

test('every clinical key is listed for clinical review, and none is approved without sign-off', () => {
  const clinical = [...keys(ar)].filter((k) => k.startsWith('clinical.')).sort();
  expect(clinical.length).toBeGreaterThan(0);
  expect(Object.keys(review.keys).sort()).toEqual(clinical);
  for (const entry of Object.values(review.keys)) {
    expect(entry.status).toBe('pending');
  }
});

const placeholders = (text: string) => [...text.matchAll(/{{\w+}}/g)].map((m) => m[0]).sort();

test('every key has the same placeholders in both languages', () => {
  const flat = (value: object, prefix = ''): [string, string][] =>
    Object.entries(value).flatMap(([k, v]) =>
      typeof v === 'object' ? flat(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v as string]],
    );
  const english = new Map(flat(en).map(([k, v]) => [k.replace(PLURAL_SUFFIX, ''), v]));
  for (const [key, text] of flat(ar)) {
    const plain = key.replace(PLURAL_SUFFIX, '');
    const other = english.get(plain) ?? '';
    const expected = placeholders(other).filter((p) => p !== '{{count}}');
    expect([key, placeholders(text).filter((p) => p !== '{{count}}')]).toEqual([key, expected]);
  }
});

test.each([
  [0, 'مفيش مستشفيات'],
  [1, 'مستشفى واحدة'],
  [2, 'مستشفتين'],
  [3, '3 مستشفيات'],
  [10, '10 مستشفيات'],
  [11, '11 مستشفى'],
  [99, '99 مستشفى'],
  [100, '100 مستشفى'],
])('Arabic counts %d with the right plural form', (count, expected) => {
  expect(i18n.getFixedT('ar')('hospitals.count', { count })).toBe(expected);
});

test.each([
  [1, '1 change waiting to be saved to your account.'],
  [2, '2 changes waiting to be saved to your account.'],
])('English counts %d with the right plural form', (count, expected) => {
  expect(i18n.getFixedT('en')('sync.pending', { count })).toBe(expected);
});

test('no Arabic text starts with a Latin letter, which would lay the paragraph out left to right', () => {
  const flat = (value: object, prefix = ''): [string, string][] =>
    Object.entries(value).flatMap(([k, v]) =>
      typeof v === 'object' ? flat(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v as string]],
    );
  const latinFirst = flat(ar)
    .filter(([key, text]) => /^[A-Za-z]/.test(text) && key !== 'nav.brand' && key !== 'language.en')
    .map(([key]) => key);
  expect(latinFirst).toEqual([]);
});
