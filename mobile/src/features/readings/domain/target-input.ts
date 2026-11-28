import type { ClinicalDefaults } from './clinical-data';
import { parseWhole } from './reading-input';

export type TargetsDraft = {
  systolicUpper: string;
  systolicLower: string;
  diastolicUpper: string;
  diastolicLower: string;
  pulseLower: string;
  pulseUpper: string;
};

type TargetFields = {
  readonly systolicUpperMmhg: number;
  readonly systolicLowerMmhg: number | null;
  readonly diastolicUpperMmhg: number;
  readonly diastolicLowerMmhg: number | null;
  readonly pulseLowerBpm: number | null;
  readonly pulseUpperBpm: number | null;
};

declare const validated: unique symbol;

export type ValidTargets = TargetFields & { readonly [validated]: true };

export type TargetField = keyof TargetsDraft;
export type TargetErrorCode =
  'required' | 'notANumber' | 'impossible' | 'notBelowUpper' | 'notAboveDiastolic';
export type TargetErrors = Partial<Record<TargetField, TargetErrorCode>>;

export const emptyTargetsDraft: TargetsDraft = {
  systolicUpper: '',
  systolicLower: '',
  diastolicUpper: '',
  diastolicLower: '',
  pulseLower: '',
  pulseUpper: '',
};

export function validateTargets(
  draft: TargetsDraft,
  defaults: Pick<ClinicalDefaults, 'reject'>,
): { ok: true; value: ValidTargets } | { ok: false; errors: TargetErrors } {
  const errors: TargetErrors = {};
  const { reject } = defaults;
  const read = (field: TargetField, required: boolean, lowest: number, highest: number) => {
    if (draft[field].trim() === '') {
      if (required) errors[field] = 'required';
      return null;
    }
    const n = parseWhole(draft[field]);
    if (n == null) errors[field] = 'notANumber';
    else if (n < lowest || n > highest) errors[field] = 'impossible';
    return n;
  };
  const pressure = (field: TargetField, required: boolean) =>
    read(field, required, reject.pressureMinMmhg, reject.pressureMaxMmhg);
  const pulse = (field: TargetField) => read(field, false, reject.pulseMinBpm, reject.pulseMaxBpm);

  const systolicUpper = pressure('systolicUpper', true);
  const systolicLower = pressure('systolicLower', false);
  const diastolicUpper = pressure('diastolicUpper', true);
  const diastolicLower = pressure('diastolicLower', false);
  const pulseLower = pulse('pulseLower');
  const pulseUpper = pulse('pulseUpper');
  const below = (field: TargetField, lower: number | null, upper: number | null) => {
    if (lower != null && upper != null && errors[field] == null && lower >= upper) {
      errors[field] = 'notBelowUpper';
    }
  };
  below('systolicLower', systolicLower, systolicUpper);
  below('diastolicLower', diastolicLower, diastolicUpper);
  below('pulseLower', pulseLower, pulseUpper);
  if (
    systolicUpper != null &&
    diastolicUpper != null &&
    errors.systolicUpper == null &&
    errors.diastolicUpper == null &&
    systolicUpper <= diastolicUpper
  ) {
    errors.systolicUpper = 'notAboveDiastolic';
  }

  if (Object.keys(errors).length > 0 || systolicUpper == null || diastolicUpper == null) {
    return { ok: false, errors };
  }
  const value: TargetFields = {
    systolicUpperMmhg: systolicUpper,
    systolicLowerMmhg: systolicLower,
    diastolicUpperMmhg: diastolicUpper,
    diastolicLowerMmhg: diastolicLower,
    pulseLowerBpm: pulseLower,
    pulseUpperBpm: pulseUpper,
  };
  return { ok: true, value: value as ValidTargets };
}
