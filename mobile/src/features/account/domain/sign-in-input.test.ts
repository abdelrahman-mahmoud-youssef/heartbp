import { countryChoices, defaultCountry } from './countries';
import { validateCode, validatePhone } from './sign-in-input';

test.each([
  ['01001234567', '01001234567'],
  ['٠١٠٠١٢٣٤٥٦٧', '01001234567'],
  ['۰۱۰۰۱۲۳۴۵۶۷', '01001234567'],
  ['+20 100 123-4567', '+201001234567'],
  ['(010) 0123 4567', '01001234567'],
])('accepts the phone %j as %j', (raw, phone) => {
  expect(validatePhone(raw)).toEqual({ ok: true, phone });
});

test.each([
  ['', 'required'],
  ['   ', 'required'],
  ['12345', 'invalid'],
  ['1234567890123456', 'invalid'],
  ['010-abc', 'invalid'],
  ['20+100', 'invalid'],
])('rejects the phone %j as %s', (raw, error) => {
  expect(validatePhone(raw)).toEqual({ ok: false, error });
});

test.each([
  ['482910', '482910'],
  ['٤٨٢٩١٠', '482910'],
  [' 482 910 ', '482910'],
])('accepts the code %j', (raw, code) => {
  expect(validateCode(raw)).toEqual({ ok: true, code });
});

test.each(['', '48291', '4829101', '48a910'])('rejects the code %j', (raw) => {
  expect(validateCode(raw)).toEqual({ ok: false, error: 'invalid' });
});

test('the country defaults to the device region and keeps it selectable when unlisted', () => {
  expect(defaultCountry('sa')).toEqual({ region: 'SA', callingCode: '966' });
  expect(defaultCountry(null)).toEqual({ region: 'EG', callingCode: '20' });
  const de = defaultCountry('DE');
  expect(de).toEqual({ region: 'DE', callingCode: null });
  expect(countryChoices(de)[0]).toEqual(de);
  expect(countryChoices(defaultCountry('EG')).filter((c) => c.region === 'EG')).toHaveLength(1);
});
