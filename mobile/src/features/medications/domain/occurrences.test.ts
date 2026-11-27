import { toInstant } from './local-time';
import type { Medication, Schedule } from './medication';
import { occurrences } from './occurrences';
import { EVERY_DAY, weekdayMask } from './weekdays';

const medication: Medication = {
  id: 'med-1',
  name: 'x',
  doseText: 'x',
  instructions: null,
  startDate: '2026-04-20',
  endDate: null,
  active: true,
};

const schedule = (timeOfDay: string, weekdays = EVERY_DAY): Schedule => ({
  id: `sched-${timeOfDay}`,
  timeOfDay,
  weekdays,
  createdAt: new Date(2026, 0, 1),
});

test('every day at two times, in time order', () => {
  const result = occurrences(
    medication,
    [schedule('20:00'), schedule('08:00')],
    '2026-04-20',
    '2026-04-21',
  );

  expect(result.map((o) => o.scheduledLocal)).toEqual([
    '2026-04-20T08:00',
    '2026-04-20T20:00',
    '2026-04-21T08:00',
    '2026-04-21T20:00',
  ]);
});

test('chosen weekdays only', () => {
  const sundaysAndWednesdays = weekdayMask([0, 3]);
  const result = occurrences(
    { ...medication, startDate: '2026-04-19' },
    [schedule('09:00', sundaysAndWednesdays)],
    '2026-04-19',
    '2026-04-25',
  );

  expect(result.map((o) => o.scheduledLocal)).toEqual(['2026-04-19T09:00', '2026-04-22T09:00']);
});

test('start and end dates are inclusive and nothing is produced outside them', () => {
  const result = occurrences(
    { ...medication, startDate: '2026-04-21', endDate: '2026-04-22' },
    [schedule('08:00')],
    '2026-04-20',
    '2026-04-25',
  );

  expect(result.map((o) => o.scheduledLocal)).toEqual(['2026-04-21T08:00', '2026-04-22T08:00']);
});

test('a stopped medication produces nothing', () => {
  expect(
    occurrences({ ...medication, active: false }, [schedule('08:00')], '2026-04-20', '2026-04-21'),
  ).toEqual([]);
});

test('dose times before the schedule existed are not produced', () => {
  const created = { ...schedule('08:00'), createdAt: new Date(2026, 3, 20, 12) };
  const result = occurrences(medication, [created], '2026-04-20', '2026-04-21');

  expect(result.map((o) => o.scheduledLocal)).toEqual(['2026-04-21T08:00']);
});

describe('across the Egypt DST change on 2026-04-24 (Africa/Cairo)', () => {
  test('the test zone really changes offset, so this test proves something', () => {
    expect(process.env.TZ).toBe('Africa/Cairo');
    expect(new Date(2026, 3, 23, 8).getTimezoneOffset()).toBe(-120);
    expect(new Date(2026, 3, 24, 8).getTimezoneOffset()).toBe(-180);
  });

  test('08:00 stays 08:00 local on both sides', () => {
    const result = occurrences(medication, [schedule('08:00')], '2026-04-23', '2026-04-24');

    expect(result.map((o) => o.scheduledAt.getHours())).toEqual([8, 8]);
    expect(result.map((o) => o.scheduledAt.toISOString())).toEqual([
      '2026-04-23T06:00:00.000Z',
      '2026-04-24T05:00:00.000Z',
    ]);
  });

  test('08:00 stays 08:00 local when DST ends on 2026-10-29', () => {
    const result = occurrences(medication, [schedule('08:00')], '2026-10-29', '2026-10-30');

    expect(result.map((o) => o.scheduledAt.toISOString())).toEqual([
      '2026-10-29T05:00:00.000Z',
      '2026-10-30T06:00:00.000Z',
    ]);
  });

  test('a time skipped by the change falls forward by the gap', () => {
    expect(toInstant('2026-04-24T00:30').getHours()).toBe(1);
    expect(toInstant('2026-04-24T00:30').getMinutes()).toBe(30);
  });
});
