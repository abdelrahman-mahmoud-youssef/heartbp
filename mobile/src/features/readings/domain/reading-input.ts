import { westernDigits } from '@/core/i18n/format';

import type { ClinicalDefaults } from './clinical-data';
import type { Arm, Position } from './reading';

export type ReadingDraft = {
  systolic: string;
  diastolic: string;
  pulse: string;
  measuredAt: Date;
  arm: Arm | null;
  position: Position | null;
  note: string;
};

type ReadingFields = {
  readonly systolicMmhg: number;
  readonly diastolicMmhg: number;
  readonly pulseBpm: number | null;
  readonly measuredAt: Date;
  readonly arm: Arm | null;
  readonly position: Position | null;
  readonly note: string | null;
};

declare const validated: unique symbol;

// Only validateReading produces this type (entry validation, heartbp-clinical-safety §6).
export type ValidReading = ReadingFields & { readonly [validated]: true };

export type ReadingField = 'systolic' | 'diastolic' | 'pulse' | 'measuredAt' | 'note';
export type ReadingErrorCode =
  'required' | 'notANumber' | 'impossible' | 'notAboveDiastolic' | 'inFuture' | 'tooLong';
export type ReadingErrors = Partial<Record<ReadingField, ReadingErrorCode>>;

export const NOTE_MAX = 500;
const CLOCK_SKEW_MS = 60_000;

// A whole number typed with any digits an Arabic keyboard offers.
export function parseWhole(text: string): number | null {
  const digits = westernDigits(text.trim());
  return /^\d{1,4}$/.test(digits) ? Number(digits) : null;
}

export type ReadingCheck =
  { ok: true; value: ValidReading; confirm: ReadingField[] } | { ok: false; errors: ReadingErrors };

// The reject tier blocks; the confirm tier only asks the patient to check the value, which can be saved.
export function validateReading(
  draft: ReadingDraft,
  defaults: Pick<ClinicalDefaults, 'reject' | 'confirm'>,
  now: Date,
): ReadingCheck {
  const errors: ReadingErrors = {};
  const { reject, confirm } = defaults;
  const whole = (field: 'systolic' | 'diastolic' | 'pulse', lowest: number, highest: number) => {
    const n = parseWhole(draft[field]);
    if (n == null) errors[field] = 'notANumber';
    else if (n < lowest || n > highest) errors[field] = 'impossible';
    return n;
  };
  const pressure = (field: 'systolic' | 'diastolic') => {
    if (draft[field].trim() === '') {
      errors[field] = 'required';
      return null;
    }
    return whole(field, reject.pressureMinMmhg, reject.pressureMaxMmhg);
  };

  const systolic = pressure('systolic');
  const diastolic = pressure('diastolic');
  const pulse =
    draft.pulse.trim() === '' ? null : whole('pulse', reject.pulseMinBpm, reject.pulseMaxBpm);
  if (
    systolic != null &&
    diastolic != null &&
    errors.systolic == null &&
    errors.diastolic == null
  ) {
    if (systolic <= diastolic) errors.systolic = 'notAboveDiastolic';
  }
  if (draft.measuredAt.getTime() > now.getTime() + CLOCK_SKEW_MS) errors.measuredAt = 'inFuture';
  const note = draft.note.trim();
  if (note.length > NOTE_MAX) errors.note = 'tooLong';

  if (Object.keys(errors).length > 0 || systolic == null || diastolic == null) {
    return { ok: false, errors };
  }
  const outside = (v: number, lowest: number, highest: number) => v < lowest || v > highest;
  const check: ReadingField[] = [];
  if (outside(systolic, confirm.pressureMinMmhg, confirm.pressureMaxMmhg)) check.push('systolic');
  if (outside(diastolic, confirm.pressureMinMmhg, confirm.pressureMaxMmhg)) check.push('diastolic');
  if (pulse != null && outside(pulse, confirm.pulseMinBpm, confirm.pulseMaxBpm))
    check.push('pulse');
  const value: ReadingFields = {
    systolicMmhg: systolic,
    diastolicMmhg: diastolic,
    pulseBpm: pulse,
    measuredAt: draft.measuredAt,
    arm: draft.arm,
    position: draft.position,
    note: note === '' ? null : note,
  };
  return { ok: true, value: value as ValidReading, confirm: check };
}
