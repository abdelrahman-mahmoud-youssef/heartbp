import { adherence } from './adherence';
import { chartScale, fraction } from './chart-scale';
import { dailyAverages, periodAverage } from './daily-averages';

const at = (day: number, hour: number, s: number, d: number) => ({
  measuredAt: new Date(2026, 10, day, hour, 0),
  systolicMmhg: s,
  diastolicMmhg: d,
});

test('readings are averaged per local day, with empty days kept, oldest first', () => {
  const days = dailyAverages(
    [at(29, 8, 131, 85), at(29, 20, 120, 80), at(27, 9, 140, 90), at(20, 9, 150, 95)],
    '2026-11-29',
    3,
  );
  expect(days).toEqual([
    { date: '2026-11-27', average: { systolicMmhg: 140, diastolicMmhg: 90, count: 1 } },
    { date: '2026-11-28', average: null },
    { date: '2026-11-29', average: { systolicMmhg: 126, diastolicMmhg: 83, count: 2 } },
  ]);
});

test('the period average weighs each reading once, not each day', () => {
  const days = dailyAverages(
    [at(29, 8, 120, 80), at(29, 9, 120, 80), at(28, 9, 150, 90)],
    '2026-11-29',
    7,
  );
  expect(periodAverage(days)).toEqual({ systolicMmhg: 130, diastolicMmhg: 83, count: 3 });
  expect(periodAverage(dailyAverages([], '2026-11-29', 7))).toBeNull();
});

test('the chart scale is whole tens around the data and never below zero', () => {
  expect(chartScale([82, 131, 130])).toEqual({ low: 70, high: 150 });
  expect(chartScale([5, 40])).toEqual({ low: 0, high: 50 });
  expect(fraction(110, { low: 70, high: 150 })).toBe(0.5);
  expect(fraction(200, { low: 70, high: 150 })).toBe(1);
});

test('adherence counts taken, skipped and missed doses, and leaves pending ones out', () => {
  expect(
    adherence([
      { status: 'taken' },
      { status: 'taken' },
      { status: 'skipped' },
      { status: 'missed' },
      { status: 'pending' },
    ]),
  ).toEqual({ taken: 2, skipped: 1, missed: 1 });
});
