import { contrastRatio } from './contrast';
import { tokenSets, type ColorRole } from './tokens';

const BODY = 4.5;
const LARGE_OR_UI = 3;

const textPairs: [foreground: ColorRole, background: ColorRole, minimum: number][] = [
  ['ink', 'paper', BODY],
  ['ink', 'surface', BODY],
  ['ink', 'nowSoft', BODY],
  ['ink', 'sunken', BODY],
  ['ink', 'accentSoft', BODY],
  ['inkMuted', 'paper', BODY],
  ['inkMuted', 'surface', BODY],
  ['inkMuted', 'sunken', BODY],
  ['onRail', 'rail', BODY],
  ['onRailMuted', 'rail', BODY],
  ['ink', 'onRail', BODY],
  ['accentInk', 'surface', BODY],
  ['statusWithin', 'statusWithinSoft', BODY],
  ['statusAbove', 'statusAboveSoft', BODY],
  ['statusBelow', 'statusBelowSoft', BODY],
  ['statusSevere', 'statusSevereSoft', BODY],
  ['onPrimary', 'primaryPressed', BODY],
  ['onStatusSevere', 'emergencyPressed', BODY],
  ['primary', 'paper', BODY],
  ['primary', 'surface', BODY],
  ['onPrimary', 'primary', BODY],
  ['nowMark', 'paper', BODY],
  ['nowMark', 'nowSoft', LARGE_OR_UI],
  ['statusWithin', 'paper', BODY],
  ['statusWithin', 'surface', BODY],
  ['statusAbove', 'paper', BODY],
  ['statusAbove', 'surface', BODY],
  ['statusBelow', 'paper', BODY],
  ['statusBelow', 'surface', BODY],
  ['statusSevere', 'paper', BODY],
  ['statusSevere', 'surface', BODY],
  ['onStatusSevere', 'statusSevere', BODY],
  ['destructive', 'paper', BODY],
  ['destructive', 'surface', BODY],
  ['onPrimary', 'emergency', BODY],
  ['emergency', 'emergencyBackground', BODY],
  ['onStatusSevere', 'emergency', BODY],
  ['ink', 'emergencyBackground', BODY],
  ['outline', 'paper', LARGE_OR_UI],
  ['outline', 'surface', LARGE_OR_UI],
  ['focus', 'paper', LARGE_OR_UI],
  ['focus', 'surface', LARGE_OR_UI],
  ['chartBar', 'surface', LARGE_OR_UI],
  ['accentInk', 'surface', LARGE_OR_UI],
  ['accent', 'rail', LARGE_OR_UI],
  ['emergency', 'paper', LARGE_OR_UI],
];

describe.each(Object.entries(tokenSets))('token set %s', (_, set) => {
  test.each(textPairs)('%s on %s meets %d:1', (foreground, background, minimum) => {
    expect(contrastRatio(set.color[foreground], set.color[background])).toBeGreaterThanOrEqual(
      minimum,
    );
  });
});

test('contrastRatio matches the WCAG reference values', () => {
  expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
  expect(contrastRatio('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
});
