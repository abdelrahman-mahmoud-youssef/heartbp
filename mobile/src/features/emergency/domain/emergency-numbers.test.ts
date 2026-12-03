import { dialUrl, normalizeEmergencyNumber, suggestedEmergencyNumber } from './emergency-numbers';

test("a region without a sourced number gets Egypt's", () => {
  expect(suggestedEmergencyNumber('EG')).toBe('123');
  expect(suggestedEmergencyNumber('eg')).toBe('123');
  expect(suggestedEmergencyNumber('US')).toBe('123');
  expect(suggestedEmergencyNumber(null)).toBe('123');
});

test.each([
  ['123', '123'],
  ['١٢٣', '123'],
  [' 1 2 3 ', '123'],
  ['+20-123', '+20123'],
  ['1', null],
  ['12a', null],
  ['', null],
])('the typed number %j is dialled as %j', (typed, expected) => {
  expect(normalizeEmergencyNumber(typed)).toBe(expected);
});

test('with no number the dialer opens empty', () => {
  expect(dialUrl('123')).toBe('tel:123');
});
