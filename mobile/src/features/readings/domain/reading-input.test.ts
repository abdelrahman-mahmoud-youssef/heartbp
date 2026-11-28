import { clinicalDefaults } from './clinical-data';
import { parseWhole, validateReading, type ReadingDraft } from './reading-input';
import { emptyTargetsDraft, validateTargets } from './target-input';

const now = new Date(2026, 10, 28, 9, 0);

const draft = (change: Partial<ReadingDraft> = {}): ReadingDraft => ({
  systolic: '128',
  diastolic: '82',
  pulse: '',
  measuredAt: now,
  arm: null,
  position: null,
  note: '',
  ...change,
});

const check = (change: Partial<ReadingDraft>) =>
  validateReading(draft(change), clinicalDefaults, now);

test('numbers typed with Arabic-Indic or Persian digits are read as Western digits', () => {
  expect(parseWhole('١٢٨')).toBe(128);
  expect(parseWhole('۸۲')).toBe(82);
  expect(parseWhole(' 70 ')).toBe(70);
  expect(parseWhole('12.5')).toBeNull();
  expect(parseWhole('-5')).toBeNull();
});

test('a typical reading is valid, with nothing to confirm', () => {
  const result = check({ pulse: '٧٠', note: '  after rest  ' });
  expect(result).toEqual({
    ok: true,
    confirm: [],
    value: expect.objectContaining({
      systolicMmhg: 128,
      diastolicMmhg: 82,
      pulseBpm: 70,
      note: 'after rest',
    }),
  });
});

test.each([
  ['missing systolic', { systolic: '' }, { systolic: 'required' }],
  ['letters', { diastolic: 'abc' }, { diastolic: 'notANumber' }],
  ['above the cuff maximum', { systolic: '300' }, { systolic: 'impossible' }],
  ['a pressure of zero', { diastolic: '0' }, { diastolic: 'impossible' }],
  [
    'systolic equal to diastolic',
    { systolic: '90', diastolic: '90' },
    { systolic: 'notAboveDiastolic' },
  ],
  ['a pulse of zero', { pulse: '0' }, { pulse: 'impossible' }],
  [
    'a time in the future',
    { measuredAt: new Date(now.getTime() + 10 * 60_000) },
    { measuredAt: 'inFuture' },
  ],
  ['a long note', { note: 'x'.repeat(501) }, { note: 'tooLong' }],
] as const)('the reject tier blocks %s', (_, change, errors) => {
  expect(check(change)).toEqual({ ok: false, errors });
});

test('a real but extreme value is never blocked: it asks to be checked and can be saved', () => {
  const result = check({ systolic: '285', diastolic: '15', pulse: '35' });
  expect(result.ok).toBe(true);
  expect(result.ok && result.confirm).toEqual(['systolic', 'diastolic', 'pulse']);
});

describe('targets', () => {
  const targets = (change: Partial<typeof emptyTargetsDraft>) =>
    validateTargets({ ...emptyTargetsDraft, ...change }, clinicalDefaults);

  test('upper limits alone are enough', () => {
    expect(targets({ systolicUpper: '١٣٠', diastolicUpper: '80' })).toEqual({
      ok: true,
      value: {
        systolicUpperMmhg: 130,
        systolicLowerMmhg: null,
        diastolicUpperMmhg: 80,
        diastolicLowerMmhg: null,
        pulseLowerBpm: null,
        pulseUpperBpm: null,
      },
    });
  });

  test.each([
    ['no upper limits', {}, { systolicUpper: 'required', diastolicUpper: 'required' }],
    [
      'a lower limit at the upper one',
      { systolicUpper: '130', systolicLower: '130', diastolicUpper: '80' },
      { systolicLower: 'notBelowUpper' },
    ],
    [
      'a reversed pulse range',
      { systolicUpper: '130', diastolicUpper: '80', pulseLower: '100', pulseUpper: '60' },
      { pulseLower: 'notBelowUpper' },
    ],
    [
      'a systolic limit below the diastolic one',
      { systolicUpper: '80', diastolicUpper: '90' },
      { systolicUpper: 'notAboveDiastolic' },
    ],
    [
      'an impossible limit',
      { systolicUpper: '400', diastolicUpper: '80' },
      { systolicUpper: 'impossible' },
    ],
  ] as const)('refuses %s', (_, change, errors) => {
    expect(targets(change)).toEqual({ ok: false, errors });
  });
});
