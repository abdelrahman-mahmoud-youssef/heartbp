import data from '../../../../assets/clinical/default_categories.json';
import { clinicalDefaults } from './clinical-data';
import type { Finding } from './evaluate-reading';
import { averageSince, showsTrend } from './summary';

const now = new Date(2026, 10, 28, 9, 0);
const daysAgo = (days: number, hours = 0) =>
  new Date(now.getTime() - (days * 24 + hours) * 60 * 60_000);

describe('averages', () => {
  const reading = (days: number, s: number, d: number) => ({
    measuredAt: daysAgo(days),
    systolicMmhg: s,
    diastolicMmhg: d,
  });

  test('average the readings inside each window, rounding half away from zero', () => {
    const readings = [reading(1, 120, 80), reading(3, 131, 85), reading(10, 150, 95)];
    expect(averageSince(readings, now, 7)).toEqual({
      systolicMmhg: 126,
      diastolicMmhg: 83,
      count: 2,
    });
    expect(averageSince(readings, now, 30)).toEqual({
      systolicMmhg: 134,
      diastolicMmhg: 87,
      count: 3,
    });
  });

  test('no readings in the window means no average, not zero', () => {
    expect(averageSince([reading(40, 120, 80)], now, 30)).toBeNull();
    expect(averageSince([], now, 7)).toBeNull();
  });
});

describe('the trend notice (pending clinical review, no published source)', () => {
  const trend = clinicalDefaults.trend;
  const at = (days: number, ...findings: Finding[]) => ({ measuredAt: daysAgo(days), findings });

  test('the constants come from the data file', () => {
    expect(trend).toEqual({
      windowDays: data.trend.window_days,
      minReadings: data.trend.min_readings,
      categoriesWithoutTargets: data.trend.categories_without_targets,
    });
    expect(data.trend.clinical_review_status).toBe('pending');
  });

  test('shows at the minimum count of readings above target inside the window', () => {
    const above = Array.from({ length: trend.minReadings }, (_, i) =>
      at(i, 'aboveTarget:systolic'),
    );
    expect(showsTrend(above, now, trend)).toBe(true);
    expect(showsTrend(above.slice(1), now, trend)).toBe(false);
  });

  test('readings outside the window or within target do not count', () => {
    const readings = [
      at(0, 'aboveTarget:diastolic'),
      at(1, 'withinTarget'),
      at(2, 'aboveTarget:systolic'),
      { measuredAt: daysAgo(trend.windowDays, 1), findings: ['aboveTarget:systolic' as const] },
      at(trend.windowDays + 1, 'aboveTarget:systolic'),
    ];
    expect(showsTrend(readings, now, trend)).toBe(false);
  });

  test('without targets, the listed general categories count', () => {
    const readings = [
      at(0, 'guidelineCategory:stage2'),
      at(1, 'guidelineCategory:severe', 'severeRange'),
      at(2, 'guidelineCategory:stage2'),
      at(3, 'guidelineCategory:stage1'),
    ];
    expect(showsTrend(readings, now, trend)).toBe(true);
    expect(showsTrend(readings.slice(2), now, trend)).toBe(false);
  });
});
