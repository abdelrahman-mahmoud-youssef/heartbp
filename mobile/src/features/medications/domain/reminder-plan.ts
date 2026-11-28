import {
  addDays,
  localDateOf,
  localDateTime,
  splitTime,
  toInstant,
  weekdayOf,
  type LocalDate,
} from './local-time';
import type { Medication, Schedule } from './medication';
import { occurrences } from './occurrences';
import { EVERY_DAY, weekdaysOf } from './weekdays';

export type ReminderTrigger =
  | { kind: 'daily'; hour: number; minute: number }
  | { kind: 'weekly'; weekday: number; hour: number; minute: number }
  | { kind: 'date'; at: Date };

export type ReminderRequest = {
  id: string;
  purpose: 'dose' | 'measure';
  medicationId: string | null;
  timeOfDay: string;
  scheduledLocal: string | null;
  trigger: ReminderTrigger;
  nextAt: Date;
};

export type ReminderPlan = { requests: ReminderRequest[]; needed: number; limit: number };

// One repeating trigger per dose time keeps the pending count small; a run of one-off dates is used
// only where repeating would be wrong: an end date inside the window, or a start date still ahead.
// A one-off this close to now could already be past when it is scheduled, which iOS rejects.
const ONE_OFF_MARGIN_MS = 5_000;

export function planReminders(
  medications: readonly (Medication & { schedules: readonly Schedule[] })[],
  actedSlots: ReadonlySet<string>,
  now: Date,
  today: LocalDate,
  horizonDays: number,
  limit: number,
  measuringTime: string | null = null,
): ReminderPlan {
  const lastDay = addDays(today, horizonDays - 1);
  const all: ReminderRequest[] = [];
  for (const medication of medications) {
    if (!medication.active || medication.startDate > lastDay) continue;
    if (medication.endDate != null && medication.endDate < today) continue;
    const bounded =
      (medication.endDate != null && medication.endDate <= lastDay) || medication.startDate > today;
    for (const schedule of medication.schedules) {
      all.push(
        ...(bounded
          ? oneOffs(medication, schedule, actedSlots, now, today, lastDay)
          : repeating(medication.id, schedule, now)),
      );
    }
  }
  if (measuringTime != null) all.push(measuringReminder(measuringTime, now));
  all.sort((a, b) => a.nextAt.getTime() - b.nextAt.getTime());
  return { requests: all.slice(0, limit), needed: all.length, limit };
}

function oneOffs(
  medication: Medication,
  schedule: Schedule,
  actedSlots: ReadonlySet<string>,
  now: Date,
  today: LocalDate,
  lastDay: LocalDate,
): ReminderRequest[] {
  return occurrences(medication, [schedule], today, lastDay)
    .filter((o) => o.scheduledAt.getTime() > now.getTime() + ONE_OFF_MARGIN_MS)
    .filter((o) => !actedSlots.has(`${medication.id}|${o.scheduledLocal}`))
    .map((o) => ({
      id: `reminder-${schedule.id}-${o.scheduledLocal}`,
      purpose: 'dose' as const,
      medicationId: medication.id,
      timeOfDay: schedule.timeOfDay,
      scheduledLocal: o.scheduledLocal,
      trigger: { kind: 'date', at: o.scheduledAt },
      nextAt: o.scheduledAt,
    }));
}

function repeating(medicationId: string, schedule: Schedule, now: Date): ReminderRequest[] {
  const { hours: hour, minutes: minute } = splitTime(schedule.timeOfDay);
  const base = {
    purpose: 'dose' as const,
    medicationId,
    timeOfDay: schedule.timeOfDay,
    scheduledLocal: null,
  };
  if (schedule.weekdays === EVERY_DAY) {
    return [
      {
        ...base,
        id: `reminder-${schedule.id}-daily`,
        trigger: { kind: 'daily', hour, minute },
        nextAt: nextOn(now, schedule.timeOfDay, () => true),
      },
    ];
  }
  return weekdaysOf(schedule.weekdays).map((day) => ({
    ...base,
    id: `reminder-${schedule.id}-weekly-${day}`,
    trigger: { kind: 'weekly', weekday: day + 1, hour, minute },
    nextAt: nextOn(now, schedule.timeOfDay, (weekday) => weekday === day),
  }));
}

// The optional daily reminder to measure blood pressure shares the plan, so it counts toward the limit.
function measuringReminder(time: string, now: Date): ReminderRequest {
  const { hours: hour, minutes: minute } = splitTime(time);
  return {
    id: 'reminder-measure-daily',
    purpose: 'measure',
    medicationId: null,
    timeOfDay: time,
    scheduledLocal: null,
    trigger: { kind: 'daily', hour, minute },
    nextAt: nextOn(now, time, () => true),
  };
}

// Offsets 0 to 7 cover every weekday, including today's weekday once its time has passed.
function nextOn(now: Date, time: string, matches: (weekday: number) => boolean): Date {
  const today = localDateOf(now);
  for (let offset = 0; offset <= 7; offset++) {
    const date = addDays(today, offset);
    const at = toInstant(localDateTime(date, time));
    if (matches(weekdayOf(date)) && at > now) return at;
  }
  return toInstant(localDateTime(addDays(today, 7), time));
}
