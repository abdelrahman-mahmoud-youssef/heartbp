// The max metadata checks the digits, as the server's libphonenumber does; min checks length only.
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';

import { westernDigits } from '@/core/i18n/format';

export const contactNameMax = 100;

export type ContactDraft = { name: string; phone: string };
export type ContactField = keyof ContactDraft;
export type ContactError = 'required' | 'tooLong' | 'invalid';
export type ContactErrors = Partial<Record<ContactField, ContactError>>;
export type ValidContact = { name: string; phoneE164: string };

// A number without a leading + is read as a number of `region`, the country the patient picked.
export function normalizeContactPhone(input: string, region: string): string | null {
  const parsed = parsePhoneNumberFromString(westernDigits(input).trim(), region as CountryCode);
  return parsed != null && parsed.isValid() ? parsed.number : null;
}

export function validateContact(
  draft: ContactDraft,
  region: string,
): { ok: true; value: ValidContact } | { ok: false; errors: ContactErrors } {
  const errors: ContactErrors = {};
  const name = draft.name.trim();
  if (name === '') errors.name = 'required';
  else if ([...name].length > contactNameMax) errors.name = 'tooLong';
  const phoneE164 = draft.phone.trim() === '' ? null : normalizeContactPhone(draft.phone, region);
  if (draft.phone.trim() === '') errors.phone = 'required';
  else if (phoneE164 == null) errors.phone = 'invalid';
  return phoneE164 == null || Object.keys(errors).length > 0
    ? { ok: false, errors }
    : { ok: true, value: { name, phoneE164 } };
}
