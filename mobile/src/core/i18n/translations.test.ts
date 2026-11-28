import ar from './ar.json';
import review from './clinical-review.json';
import en from './en.json';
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
