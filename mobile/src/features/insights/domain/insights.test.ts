import { localDateOf } from '@/features/medications/domain/local-time';
import { clinicalDefaults } from '@/features/readings/domain/clinical-data';

import { readingInsights, type Insight } from './insights';

const limits = clinicalDefaults.insights;
const now = new Date(2026, 11, 10, 23, 0);
const at = (daysAgo: number, hour: number) => new Date(2026, 11, 10 - daysAgo, hour, 0);
const reading = (daysAgo: number, hour: number, systolicMmhg: number) => ({
  systolicMmhg,
  diastolicMmhg: systolicMmhg - 50,
  measuredAt: at(daysAgo, hour),
});

const find = <K extends Insight['kind']>(insights: Insight[], kind: K) =>
  insights.find((i): i is Extract<Insight, { kind: K }> => i.kind === kind);

const spread = (count: number, hour: number, systolic: number, offset = 0) =>
  Array.from({ length: count }, (_, i) => reading(offset + i * 4, hour, systolic));

test('the limits come from the clinical data file', () => {
  expect(limits).toEqual({
    windowDays: 30,
    minSpanDays: 14,
    minReadingsPerGroup: 5,
    minDifferenceMmhg: 5,
    morningHours: [4, 12],
    eveningHours: [16, 24],
    weekendDays: [5, 6],
  });
});

test('no readings means no insights', () => {
  expect(readingInsights([], [], now, limits)).toEqual([]);
});

describe('morning and evening', () => {
  const withEvening = (morningSystolic: number, morningCount = 5) => [
    ...spread(morningCount, 8, morningSystolic),
    ...spread(5, 20, 130, 1),
  ];

  test('higher mornings are described with both averages', () => {
    const insight = find(readingInsights(withEvening(140), [], now, limits), 'timeOfDay');
    expect(insight).toMatchObject({
      higher: 'morning',
      morning: { systolicMmhg: 140, count: 5 },
      evening: { systolicMmhg: 130, count: 5 },
    });
  });

  test('higher evenings are described the other way round', () => {
    expect(find(readingInsights(withEvening(120), [], now, limits), 'timeOfDay')?.higher).toBe(
      'evening',
    );
  });

  test('a difference exactly at the limit is shown, one below it is not', () => {
    expect(find(readingInsights(withEvening(135), [], now, limits), 'timeOfDay')).toBeDefined();
    expect(find(readingInsights(withEvening(134), [], now, limits), 'timeOfDay')).toBeUndefined();
  });

  test('one reading too few in a group shows nothing', () => {
    expect(
      find(readingInsights(withEvening(150, 4), [], now, limits), 'timeOfDay'),
    ).toBeUndefined();
  });

  test('readings outside both windows are ignored', () => {
    const afternoon = spread(10, 13, 170);
    expect(
      find(readingInsights([...withEvening(140), ...afternoon], [], now, limits), 'timeOfDay'),
    ).toMatchObject({ morning: { count: 5 }, evening: { count: 5 } });
  });
});

describe('the span of days', () => {
  test('readings over fewer than 14 days show nothing at all', () => {
    const short = [
      ...Array.from({ length: 5 }, (_, i) => reading(i, 8, 150)),
      ...Array.from({ length: 5 }, (_, i) => reading(i + 1, 20, 120)),
    ];
    expect(readingInsights(short, [], now, limits)).toEqual([]);
  });

  test('exactly 14 days is enough', () => {
    const edge = [
      ...Array.from({ length: 5 }, (_, i) => reading(i, 8, 150)),
      ...Array.from({ length: 4 }, (_, i) => reading(i, 20, 120)),
      reading(14, 8 + 12, 120),
    ];
    expect(find(readingInsights(edge, [], now, limits), 'timeOfDay')).toBeDefined();
  });

  test('readings older than the window do not count', () => {
    const old = [...spread(5, 8, 150, 31), ...spread(5, 20, 120, 31)];
    expect(readingInsights(old, [], now, limits)).toEqual([]);
  });
});

describe('weekend and weekdays', () => {
  const days = Array.from({ length: 28 }, (_, i) => i);
  const isWeekend = (daysAgo: number) => limits.weekendDays.includes(at(daysAgo, 12).getDay());

  test('higher weekends are described with both averages', () => {
    const readings = days.map((d) => reading(d, 12, isWeekend(d) ? 140 : 130));
    expect(find(readingInsights(readings, [], now, limits), 'weekend')).toMatchObject({
      higher: 'weekend',
      weekend: { systolicMmhg: 140, count: 8 },
      weekdays: { systolicMmhg: 130, count: 20 },
    });
  });

  test('a small difference shows nothing', () => {
    const readings = days.map((d) => reading(d, 12, isWeekend(d) ? 133 : 130));
    expect(find(readingInsights(readings, [], now, limits), 'weekend')).toBeUndefined();
  });
});

describe('days after a missed dose', () => {
  const days = Array.from({ length: 20 }, (_, i) => i + 1);
  const missedDays = new Set([2, 5, 8, 11, 14, 17]);
  const doses = days.map((d) => ({
    scheduledLocal: `${localDateOf(at(d, 8))}T08:00`,
    status: missedDays.has(d) ? ('missed' as const) : ('taken' as const),
  }));
  const readings = (afterMissed: number) =>
    days.map((d) => reading(d - 1, 12, missedDays.has(d) ? afterMissed : 130));

  test('higher readings the day after a missed dose are described', () => {
    expect(
      find(readingInsights(readings(140), doses, now, limits), 'afterMissedDose'),
    ).toMatchObject({
      afterMissed: { systolicMmhg: 140, count: 6 },
      afterTaken: { systolicMmhg: 130 },
    });
  });

  test('lower readings after a missed dose are never shown', () => {
    expect(
      find(readingInsights(readings(120), doses, now, limits), 'afterMissedDose'),
    ).toBeUndefined();
  });

  test('without dose history there is nothing to compare', () => {
    expect(
      find(readingInsights(readings(140), [], now, limits), 'afterMissedDose'),
    ).toBeUndefined();
  });

  test('a day with a skipped dose counts in neither group', () => {
    const skipped = doses.map((d) => ({ ...d, status: 'skipped' as const }));
    expect(
      find(readingInsights(readings(140), skipped, now, limits), 'afterMissedDose'),
    ).toBeUndefined();
  });
});

describe('the 30-day trend', () => {
  const readings = (earlier: number, later: number) => [
    ...Array.from({ length: 6 }, (_, i) => reading(16 + i * 2, 12, earlier)),
    ...Array.from({ length: 6 }, (_, i) => reading(i * 2, 12, later)),
  ];

  test('readings that went down are described with both halves', () => {
    expect(find(readingInsights(readings(140, 130), [], now, limits), 'trend')).toMatchObject({
      direction: 'down',
      earlier: { systolicMmhg: 140 },
      later: { systolicMmhg: 130 },
    });
  });

  test('readings that went up are described as up', () => {
    expect(find(readingInsights(readings(130, 136), [], now, limits), 'trend')?.direction).toBe(
      'up',
    );
  });

  test('a steady month shows no trend', () => {
    expect(find(readingInsights(readings(130, 132), [], now, limits), 'trend')).toBeUndefined();
  });
});
