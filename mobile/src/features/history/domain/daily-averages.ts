import { addDays, localDateOf, type LocalDate } from '@/features/medications/domain/local-time';
import { roundMeasure, type Average } from '@/features/readings/domain/summary';

export type Day = { date: LocalDate; average: Average | null };

type Reading = { measuredAt: Date; systolicMmhg: number; diastolicMmhg: number };

// One entry per calendar day of the period, oldest first, by the phone's local date.
export function dailyAverages(readings: readonly Reading[], today: LocalDate, days: number): Day[] {
  const byDate = new Map<LocalDate, Reading[]>();
  for (const r of readings) {
    const date = localDateOf(r.measuredAt);
    byDate.set(date, [...(byDate.get(date) ?? []), r]);
  }
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i - days + 1);
    const list = byDate.get(date) ?? [];
    if (list.length === 0) return { date, average: null };
    const mean = (pick: (r: Reading) => number) =>
      roundMeasure(list.reduce((total, r) => total + pick(r), 0) / list.length);
    return {
      date,
      average: {
        systolicMmhg: mean((r) => r.systolicMmhg),
        diastolicMmhg: mean((r) => r.diastolicMmhg),
        count: list.length,
      },
    };
  });
}

export function periodAverage(days: readonly Day[]): Average | null {
  const withData = days.flatMap((d) => (d.average == null ? [] : [d.average]));
  const count = withData.reduce((total, a) => total + a.count, 0);
  if (count === 0) return null;
  const weighted = (pick: (a: Average) => number) =>
    roundMeasure(withData.reduce((total, a) => total + pick(a) * a.count, 0) / count);
  return {
    systolicMmhg: weighted((a) => a.systolicMmhg),
    diastolicMmhg: weighted((a) => a.diastolicMmhg),
    count,
  };
}
