import { clinicalDefaults } from '@/features/readings/domain/clinical-data';

import { breathAt, breathsPerMinute } from './breathing';

const pattern = { inhaleSeconds: 5, exhaleSeconds: 5 };

test('the default pattern is six breaths a minute', () => {
  expect(breathsPerMinute(clinicalDefaults.breathing)).toBe(6);
  expect(clinicalDefaults.breathing.sessionMinutes).toEqual([3, 5, 10]);
});

test.each([
  [0, 'in', 5],
  [999, 'in', 5],
  [1000, 'in', 4],
  [4999, 'in', 1],
  [5000, 'out', 5],
  [9999, 'out', 1],
  [10_000, 'in', 5],
  [125_000, 'out', 5],
])('at %d ms the patient breathes %s with %d seconds left', (elapsed, phase, secondsLeft) => {
  expect(breathAt(elapsed, pattern)).toEqual({ phase, secondsLeft });
});

test('an uneven pattern splits the cycle where it says', () => {
  expect(breathAt(3999, { inhaleSeconds: 4, exhaleSeconds: 6 })).toEqual({
    phase: 'in',
    secondsLeft: 1,
  });
  expect(breathAt(4000, { inhaleSeconds: 4, exhaleSeconds: 6 })).toEqual({
    phase: 'out',
    secondsLeft: 6,
  });
});
