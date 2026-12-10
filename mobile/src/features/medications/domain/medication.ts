import { clinicalDefaults } from '@/features/readings/domain/clinical-data';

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

export const MISSED_DOSE_WINDOW_MINUTES = clinicalDefaults.doses.missedAfterMinutes;
