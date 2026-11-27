import type { LocalDate, TimeOfDay } from './local-time';

export const doseStatuses = ['pending', 'taken', 'skipped', 'missed'] as const;
export type DoseStatus = (typeof doseStatuses)[number];

export type Medication = {
  id: string;
  name: string;
  doseText: string;
  instructions: string | null;
  startDate: LocalDate;
  endDate: LocalDate | null;
  active: boolean;
};

export type Schedule = {
  id: string;
  timeOfDay: TimeOfDay;
  weekdays: number;
  createdAt: Date;
};

// Pending doses become missed this long after their time. Pending clinical review.
export const MISSED_DOSE_WINDOW_MINUTES = 120;

export function effectiveStatus(
  dose: { status: DoseStatus; scheduledAt: Date },
  now: Date,
): DoseStatus {
  if (dose.status !== 'pending') return dose.status;
  const missedAt = dose.scheduledAt.getTime() + MISSED_DOSE_WINDOW_MINUTES * 60_000;
  return now.getTime() >= missedAt ? 'missed' : 'pending';
}
