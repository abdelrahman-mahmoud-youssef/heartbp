import { addDays, localDateOf } from '@/features/medications/domain/local-time';
import type { DoseStatus } from '@/features/medications/domain/medication';
import type { ClinicalDefaults } from '@/features/readings/domain/clinical-data';
import { roundMeasure, type Average } from '@/features/readings/domain/summary';

type Reading = { systolicMmhg: number; diastolicMmhg: number; measuredAt: Date };
type Dose = { scheduledLocal: string; status: DoseStatus };
type Limits = ClinicalDefaults['insights'];

export type Insight =
  | { kind: 'timeOfDay'; higher: 'morning' | 'evening'; morning: Average; evening: Average }
  | { kind: 'weekend'; higher: 'weekend' | 'weekdays'; weekend: Average; weekdays: Average }
  | { kind: 'afterMissedDose'; afterMissed: Average; afterTaken: Average }
  | { kind: 'trend'; direction: 'up' | 'down'; earlier: Average; later: Average };

const DAY_MS = 24 * 60 * 60_000;

function average(readings: readonly Reading[]): Average {
  const mean = (pick: (r: Reading) => number) =>
    roundMeasure(readings.reduce((total, r) => total + pick(r), 0) / readings.length);
  return {
    systolicMmhg: mean((r) => r.systolicMmhg),
    diastolicMmhg: mean((r) => r.diastolicMmhg),
    count: readings.length,
  };
}

// Groups are compared on the top number; both groups must be large enough first.
function compare(a: readonly Reading[], b: readonly Reading[], limits: Limits) {
  if (a.length < limits.minReadingsPerGroup || b.length < limits.minReadingsPerGroup) return null;
  const first = average(a);
  const second = average(b);
  const difference = first.systolicMmhg - second.systolicMmhg;
  return Math.abs(difference) < limits.minDifferenceMmhg ? null : { first, second, difference };
}

const inHours = (r: Reading, [from, to]: readonly [number, number]) =>
  r.measuredAt.getHours() >= from && r.measuredAt.getHours() < to;

function timeOfDay(readings: readonly Reading[], limits: Limits): Insight | null {
  const result = compare(
    readings.filter((r) => inHours(r, limits.morningHours)),
    readings.filter((r) => inHours(r, limits.eveningHours)),
    limits,
  );
  return result == null
    ? null
    : {
        kind: 'timeOfDay',
        higher: result.difference > 0 ? 'morning' : 'evening',
        morning: result.first,
        evening: result.second,
      };
}

function weekend(readings: readonly Reading[], limits: Limits): Insight | null {
  const isWeekend = (r: Reading) => limits.weekendDays.includes(r.measuredAt.getDay());
  const result = compare(
    readings.filter(isWeekend),
    readings.filter((r) => !isWeekend(r)),
    limits,
  );
  return result == null
    ? null
    : {
        kind: 'weekend',
        higher: result.difference > 0 ? 'weekend' : 'weekdays',
        weekend: result.first,
        weekdays: result.second,
      };
}

// Shown only when readings were higher after a missed dose: the reverse could read as a reason
// to skip one.
function afterMissedDose(
  readings: readonly Reading[],
  doses: readonly Dose[],
  limits: Limits,
): Insight | null {
  const byDay = new Map<string, DoseStatus[]>();
  for (const dose of doses) {
    const day = dose.scheduledLocal.slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), dose.status]);
  }
  const previous = (r: Reading) => byDay.get(addDays(localDateOf(r.measuredAt), -1));
  const result = compare(
    readings.filter((r) => previous(r)?.includes('missed') === true),
    readings.filter((r) => previous(r)?.every((status) => status === 'taken') === true),
    limits,
  );
  return result == null || result.difference < 0
    ? null
    : { kind: 'afterMissedDose', afterMissed: result.first, afterTaken: result.second };
}

function trend(readings: readonly Reading[], from: number, limits: Limits): Insight | null {
  const middle = from + (limits.windowDays * DAY_MS) / 2;
  const result = compare(
    readings.filter((r) => r.measuredAt.getTime() >= middle),
    readings.filter((r) => r.measuredAt.getTime() < middle),
    limits,
  );
  return result == null
    ? null
    : {
        kind: 'trend',
        direction: result.difference > 0 ? 'up' : 'down',
        earlier: result.second,
        later: result.first,
      };
}

export function readingInsights(
  readings: readonly Reading[],
  doses: readonly Dose[],
  now: Date,
  limits: Limits,
): Insight[] {
  const from = now.getTime() - limits.windowDays * DAY_MS;
  const recent = readings.filter(
    (r) => r.measuredAt.getTime() >= from && r.measuredAt.getTime() <= now.getTime(),
  );
  if (recent.length === 0) return [];
  const times = recent.map((r) => r.measuredAt.getTime());
  if ((Math.max(...times) - Math.min(...times)) / DAY_MS < limits.minSpanDays) return [];
  return [
    trend(recent, from, limits),
    timeOfDay(recent, limits),
    weekend(recent, limits),
    afterMissedDose(recent, doses, limits),
  ].filter((insight) => insight != null);
}
