import { addDays, localDateOf, type LocalDate } from '@/features/medications/domain/local-time';
import type { DoseStatus } from '@/features/medications/domain/medication';
import { clinicalDefaults } from '@/features/readings/domain/clinical-data';
import type { ReadingStatus, TargetLimits } from '@/features/readings/domain/evaluate-reading';
import type { Targets } from '@/features/readings/domain/reading';
import { roundMeasure, type Average } from '@/features/readings/domain/summary';

import { adherence, type Adherence } from './adherence';
import { dailyAverages, periodAverage } from './daily-averages';

export const reportPeriods = [7, 30, 90] as const;
export type ReportPeriod = (typeof reportPeriods)[number];

export type ReportReading = {
  measuredAt: Date;
  systolicMmhg: number;
  diastolicMmhg: number;
  pulseBpm: number | null;
  note: string | null;
  status: ReadingStatus;
};

export type ReportTargets = TargetLimits & Pick<Targets, 'setBy'>;

export type ResultGroup = 'severe' | 'above' | 'below' | 'within' | `category:${string}`;

export type ReportMedication = {
  name: string;
  doseText: string;
  schedules: { timeOfDay: string; weekdays: number }[];
  adherence: Adherence;
};

export type ReportSummary = {
  from: LocalDate;
  to: LocalDate;
  readings: ReportReading[];
  average: Average | null;
  averagePulseBpm: number | null;
  highest: ReportReading | null;
  lowest: ReportReading | null;
  results: { group: ResultGroup; count: number }[];
  targets: ReportTargets | null;
  medications: ReportMedication[];
};

type Input = {
  readings: readonly ReportReading[];
  targets: ReportTargets | null;
  medications: readonly { id: string; name: string; doseText: string; active: boolean }[];
  schedules: readonly { medicationId: string; timeOfDay: string; weekdays: number }[];
  doses: readonly { medicationId: string; scheduledLocal: string; status: DoseStatus }[];
  today: LocalDate;
  days: ReportPeriod;
};

const resultOrder: readonly ResultGroup[] = [
  'severe',
  'above',
  'below',
  'within',
  ...clinicalDefaults.categories.map((c) => `category:${c.name}` as const),
];

const groupOf = (status: ReadingStatus): ResultGroup =>
  status.kind === 'category' ? `category:${status.name}` : status.kind;

const higher = (a: ReportReading, b: ReportReading) =>
  a.systolicMmhg - b.systolicMmhg || a.diastolicMmhg - b.diastolicMmhg;

export function summarizeReport(input: Input): ReportSummary {
  const from = addDays(input.today, 1 - input.days);
  const inPeriod = (date: LocalDate) => date >= from && date <= input.today;

  const readings = input.readings
    .filter((r) => inPeriod(localDateOf(r.measuredAt)))
    .sort((a, b) => b.measuredAt.getTime() - a.measuredAt.getTime());
  const pulses = readings.flatMap((r) => (r.pulseBpm == null ? [] : [r.pulseBpm]));
  const counts = new Map<ResultGroup, number>();
  for (const r of readings) counts.set(groupOf(r.status), (counts.get(groupOf(r.status)) ?? 0) + 1);

  const doses = input.doses.filter((d) => inPeriod(d.scheduledLocal.slice(0, 10)));
  const medications = input.medications
    .filter((m) => m.active)
    .map((m) => ({
      name: m.name,
      doseText: m.doseText,
      schedules: input.schedules
        .filter((s) => s.medicationId === m.id)
        .map(({ timeOfDay, weekdays }) => ({ timeOfDay, weekdays }))
        .sort((a, b) => a.timeOfDay.localeCompare(b.timeOfDay)),
      adherence: adherence(doses.filter((d) => d.medicationId === m.id)),
    }));

  return {
    from,
    to: input.today,
    readings,
    average: periodAverage(dailyAverages(readings, input.today, input.days)),
    averagePulseBpm:
      pulses.length === 0
        ? null
        : roundMeasure(pulses.reduce((total, p) => total + p, 0) / pulses.length),
    highest: readings.reduce<ReportReading | null>(
      (best, r) => (best == null || higher(r, best) > 0 ? r : best),
      null,
    ),
    lowest: readings.reduce<ReportReading | null>(
      (best, r) => (best == null || higher(r, best) < 0 ? r : best),
      null,
    ),
    results: resultOrder.flatMap((group) => {
      const count = counts.get(group);
      return count == null ? [] : [{ group, count }];
    }),
    targets: input.targets,
    medications,
  };
}
