import { contactNameMax, normalizeContactPhone, validateContact } from './contact-input';
import { mapLink } from './emergency-message';

test.each([
  ['01001234567', 'EG', '+201001234567'],
  ['٠١٠٠١٢٣٤٥٦٧', 'EG', '+201001234567'],
  ['010 0123 4567', 'EG', '+201001234567'],
  ['+966 50 123 4567', 'EG', '+966501234567'],
  ['0501234567', 'SA', '+966501234567'],
])('%s in %s is saved as %s', (input, region, expected) => {
  expect(normalizeContactPhone(input, region)).toBe(expected);
});

test.each([['123'], ['0100123'], ['not a number'], ['+20'], ['01301234567'], ['+201301234567']])(
  '%s is refused',
  (input) => {
    expect(normalizeContactPhone(input, 'EG')).toBeNull();
  },
);

test('a contact needs a name and a valid number', () => {
  expect(validateContact({ name: '  أحمد  ', phone: '01001234567' }, 'EG')).toEqual({
    ok: true,
    value: { name: 'أحمد', phoneE164: '+201001234567' },
  });
  expect(validateContact({ name: ' ', phone: '' }, 'EG')).toEqual({
    ok: false,
    errors: { name: 'required', phone: 'required' },
  });
  expect(validateContact({ name: 'x'.repeat(contactNameMax + 1), phone: '123' }, 'EG')).toEqual({
    ok: false,
    errors: { name: 'tooLong', phone: 'invalid' },
  });
});

test('the map link carries five decimals', () => {
  expect(mapLink({ latitude: 30.044419, longitude: 31.235711, at: new Date() })).toBe(
    'https://maps.google.com/?q=30.04442,31.23571',
  );
});
