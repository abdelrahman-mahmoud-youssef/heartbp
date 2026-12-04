import {
  contactNameMax,
  normalizeContactPhone,
  validateContact,
  withoutEgyptPrefix,
} from './contact-input';
import { mapLink } from './emergency-message';

test.each([
  ['01001234567', '+201001234567'],
  ['1001234567', '+201001234567'],
  ['٠١٠٠١٢٣٤٥٦٧', '+201001234567'],
  ['010 0123 4567', '+201001234567'],
  ['+966 50 123 4567', '+966501234567'],
])('%s is saved as %s', (input, expected) => {
  expect(normalizeContactPhone(input)).toBe(expected);
});

test.each([
  ['+20 100 123 4567', '01001234567'],
  ['00201001234567', '01001234567'],
  ['01001234567', '01001234567'],
  ['+966501234567', '+966501234567'],
])('a picked %s fills the field as %s', (picked, expected) => {
  expect(withoutEgyptPrefix(picked)).toBe(expected);
});

test.each([['123'], ['0100123'], ['not a number'], ['+20'], ['01301234567'], ['+201301234567']])(
  '%s is refused',
  (input) => {
    expect(normalizeContactPhone(input)).toBeNull();
  },
);

test('a contact needs a name and a valid number', () => {
  expect(validateContact({ name: '  أحمد  ', phone: '01001234567' })).toEqual({
    ok: true,
    value: { name: 'أحمد', phoneE164: '+201001234567' },
  });
  expect(validateContact({ name: ' ', phone: '' })).toEqual({
    ok: false,
    errors: { name: 'required', phone: 'required' },
  });
  expect(validateContact({ name: 'x'.repeat(contactNameMax + 1), phone: '123' })).toEqual({
    ok: false,
    errors: { name: 'tooLong', phone: 'invalid' },
  });
});

test('the map link carries five decimals', () => {
  expect(mapLink({ latitude: 30.044419, longitude: 31.235711, at: new Date() })).toBe(
    'https://maps.google.com/?q=30.04442,31.23571',
  );
});
