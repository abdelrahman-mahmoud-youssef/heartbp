import { isLocalDate, type LocalDate, type TimeOfDay } from './local-time';

export type MedicationDraft = {
  name: string;
  doseText: string;
  instructions: string;
  times: readonly TimeOfDay[];
  weekdays: number;
  startDate: LocalDate;
  endDate: LocalDate | null;
};

type MedicationFields = {
  readonly name: string;
  readonly doseText: string;
  readonly instructions: string | null;
  readonly times: readonly TimeOfDay[];
  readonly weekdays: number;
  readonly startDate: LocalDate;
  readonly endDate: LocalDate | null;
};

declare const validated: unique symbol;

// Only validateMedication produces this type, so repositories can trust it without re-checking.
export type ValidMedication = MedicationFields & { readonly [validated]: true };

export type MedicationField =
  'name' | 'doseText' | 'instructions' | 'times' | 'weekdays' | 'startDate' | 'endDate';
export type MedicationErrorCode =
  'required' | 'tooLong' | 'duplicateTime' | 'endBeforeStart' | 'invalidDate';
export type MedicationErrors = Partial<Record<MedicationField, MedicationErrorCode>>;

export const NAME_MAX = 100;
export const DOSE_TEXT_MAX = 200;
export const INSTRUCTIONS_MAX = 500;

export function validateMedication(
  draft: MedicationDraft,
): { ok: true; value: ValidMedication } | { ok: false; errors: MedicationErrors } {
  const errors: MedicationErrors = {};
  const name = draft.name.trim();
  const instructions = draft.instructions.trim();

  if (name === '') errors.name = 'required';
  else if (name.length > NAME_MAX) errors.name = 'tooLong';
  if (draft.doseText.trim() === '') errors.doseText = 'required';
  else if (draft.doseText.length > DOSE_TEXT_MAX) errors.doseText = 'tooLong';
  if (instructions.length > INSTRUCTIONS_MAX) errors.instructions = 'tooLong';
  if (draft.times.length === 0) errors.times = 'required';
  else if (new Set(draft.times).size !== draft.times.length) errors.times = 'duplicateTime';
  if (draft.weekdays === 0) errors.weekdays = 'required';
  if (!isLocalDate(draft.startDate)) errors.startDate = 'invalidDate';
  if (draft.endDate != null && !isLocalDate(draft.endDate)) errors.endDate = 'invalidDate';
  else if (draft.endDate != null && draft.endDate < draft.startDate)
    errors.endDate = 'endBeforeStart';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const value: MedicationFields = {
    name,
    // Dose wording is clinical: stored exactly as the patient typed it.
    doseText: draft.doseText,
    instructions: instructions === '' ? null : instructions,
    times: [...draft.times].sort(),
    weekdays: draft.weekdays,
    startDate: draft.startDate,
    endDate: draft.endDate,
  };
  return { ok: true, value: value as ValidMedication };
}
