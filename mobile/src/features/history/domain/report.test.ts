import type { ReadingStatus } from '@/features/readings/domain/evaluate-reading';

import { summarizeReport, type ReportReading } from './report';

const today = '2026-11-29';

function reading(
  at: string,
  systolicMmhg: number,
  diastolicMmhg: number,
  status: ReadingStatus,
  pulseBpm: number | null = null,
): ReportReading {
  return { measuredAt: new Date(at), systolicMmhg, diastolicMmhg, pulseBpm, note: null, status };
}

const within: ReadingStatus = { kind: 'within' };
const above: ReadingStatus = { kind: 'above', measures: ['systolic'] };
const severe: ReadingStatus = { kind: 'severe' };

const medication = { id: 'm1', name: 'Amlodipine', doseText: '5 mg', active: true };
const stopped = { id: 'm2', name: 'Old', doseText: '1 tablet', active: false };

const empty = {
  readings: [],
  targets: null,
  medications: [],
  schedules: [],
  doses: [],
  today,
  days: 30,
} as const;

test('an empty period has no readings, averages or extremes', () => {
  const summary = summarizeReport(empty);

  expect(summary.from).toBe('2026-10-31');
  expect(summary.to).toBe(today);
  expect(summary.readings).toEqual([]);
  expect(summary.average).toBeNull();
  expect(summary.averagePulseBpm).toBeNull();
  expect(summary.highest).toBeNull();
  expect(summary.lowest).toBeNull();
  expect(summary.results).toEqual([]);
  expect(summary.medications).toEqual([]);
});

test('one reading is the average, the highest and the lowest', () => {
  const only = reading('2026-11-28T08:00:00', 128, 82, within, 70);

  const summary = summarizeReport({ ...empty, readings: [only] });

  expect(summary.readings).toEqual([only]);
  expect(summary.average).toEqual({ systolicMmhg: 128, diastolicMmhg: 82, count: 1 });
  expect(summary.averagePulseBpm).toBe(70);
  expect(summary.highest).toBe(only);
  expect(summary.lowest).toBe(only);
  expect(summary.results).toEqual([{ group: 'within', count: 1 }]);
});

test('readings outside the period are left out and the rest come newest first', () => {
  const inside = reading('2026-11-23T08:00:00', 130, 80, within);
  const newest = reading('2026-11-29T07:30:00', 140, 88, above);
  const before = reading('2026-11-22T23:59:00', 190, 100, severe);

  const summary = summarizeReport({ ...empty, readings: [inside, before, newest], days: 7 });

  expect(summary.from).toBe('2026-11-23');
  expect(summary.readings).toEqual([newest, inside]);
});

test('averages round half away from zero and pulse averages only readings that have one', () => {
  const summary = summarizeReport({
    ...empty,
    readings: [
      reading('2026-11-28T08:00:00', 121, 80, within, 71),
      reading('2026-11-27T08:00:00', 122, 81, within, null),
      reading('2026-11-26T08:00:00', 124, 82, within, 72),
    ],
  });

  expect(summary.average).toEqual({ systolicMmhg: 122, diastolicMmhg: 81, count: 3 });
  expect(summary.averagePulseBpm).toBe(72);
});

test('the highest and lowest go by the top number, then the bottom number', () => {
  const high = reading('2026-11-20T08:00:00', 150, 85, above);
  const higher = reading('2026-11-21T08:00:00', 150, 95, above);
  const low = reading('2026-11-22T08:00:00', 110, 75, within);

  const summary = summarizeReport({ ...empty, readings: [high, higher, low] });

  expect(summary.highest).toBe(higher);
  expect(summary.lowest).toBe(low);
});

test('results are counted per group in a fixed order', () => {
  const summary = summarizeReport({
    ...empty,
    readings: [
      reading('2026-11-28T08:00:00', 125, 78, { kind: 'category', name: 'elevated' }),
      reading('2026-11-27T08:00:00', 185, 100, severe),
      reading('2026-11-26T08:00:00', 135, 85, { kind: 'category', name: 'stage1' }),
      reading('2026-11-25T08:00:00', 125, 77, { kind: 'category', name: 'elevated' }),
      reading('2026-11-24T08:00:00', 100, 60, { kind: 'below', measures: ['diastolic'] }),
    ],
  });

  expect(summary.results).toEqual([
    { group: 'severe', count: 1 },
    { group: 'below', count: 1 },
    { group: 'category:stage1', count: 1 },
    { group: 'category:elevated', count: 2 },
  ]);
});

test('current medications carry their schedules and their dose counts for the period', () => {
  const summary = summarizeReport({
    ...empty,
    days: 7,
    medications: [medication, stopped],
    schedules: [
      { medicationId: 'm1', timeOfDay: '20:00', weekdays: 127 },
      { medicationId: 'm1', timeOfDay: '08:00', weekdays: 127 },
      { medicationId: 'm2', timeOfDay: '09:00', weekdays: 127 },
    ],
    doses: [
      { medicationId: 'm1', scheduledLocal: '2026-11-29T08:00', status: 'taken' },
      { medicationId: 'm1', scheduledLocal: '2026-11-28T20:00', status: 'missed' },
      { medicationId: 'm1', scheduledLocal: '2026-11-28T08:00', status: 'skipped' },
      { medicationId: 'm1', scheduledLocal: '2026-11-27T08:00', status: 'taken' },
      { medicationId: 'm1', scheduledLocal: '2026-11-29T20:00', status: 'pending' },
      { medicationId: 'm1', scheduledLocal: '2026-11-20T08:00', status: 'missed' },
      { medicationId: 'm2', scheduledLocal: '2026-11-28T09:00', status: 'taken' },
    ],
  });

  expect(summary.medications).toEqual([
    {
      name: 'Amlodipine',
      doseText: '5 mg',
      schedules: [
        { timeOfDay: '08:00', weekdays: 127 },
        { timeOfDay: '20:00', weekdays: 127 },
      ],
      adherence: { taken: 2, skipped: 1, missed: 1 },
    },
  ]);
});

test('the targets pass through unchanged', () => {
  const targets = {
    systolicUpperMmhg: 130,
    systolicLowerMmhg: null,
    diastolicUpperMmhg: 80,
    diastolicLowerMmhg: null,
    pulseLowerBpm: null,
    pulseUpperBpm: null,
    setBy: 'patient' as const,
  };

  expect(summarizeReport({ ...empty, targets }).targets).toBe(targets);
});
