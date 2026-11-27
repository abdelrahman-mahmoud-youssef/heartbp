import { addDays, localDateTime, toInstant, weekdayOf, type LocalDate } from './local-time';
import type { Medication, Schedule } from './medication';
import { includesWeekday } from './weekdays';

export type Occurrence = {
  medicationId: string;
  scheduleId: string;
  scheduledLocal: string;
  scheduledAt: Date;
};

// A dose time that existed before its schedule was created is not a dose the patient could have taken.
export function occurrences(
  medication: Medication,
  schedules: readonly Schedule[],
  from: LocalDate,
  to: LocalDate,
): Occurrence[] {
  if (!medication.active) return [];
  const out: Occurrence[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    if (date < medication.startDate) continue;
    if (medication.endDate != null && date > medication.endDate) break;
    const weekday = weekdayOf(date);
    for (const schedule of schedules) {
      if (!includesWeekday(schedule.weekdays, weekday)) continue;
      const scheduledLocal = localDateTime(date, schedule.timeOfDay);
      const scheduledAt = toInstant(scheduledLocal);
      if (scheduledAt < schedule.createdAt) continue;
      out.push({
        medicationId: medication.id,
        scheduleId: schedule.id,
        scheduledLocal,
        scheduledAt,
      });
    }
  }
  return out.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
}
