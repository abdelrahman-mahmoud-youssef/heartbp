// The max metadata checks the digits, as the server's libphonenumber does; min checks length only.
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';

import { westernDigits } from '@/core/i18n/format';

export const contactNameMax = 100;

export type ContactDraft = { name: string; phone: string };
export type ContactField = keyof ContactDraft;
export type ContactError = 'required' | 'tooLong' | 'invalid';
export type ContactErrors = Partial<Record<ContactField, ContactError>>;
export type ValidContact = { name: string; phoneE164: string };

// HeartBP serves Egypt (decided 2026-12-04): a number without a leading + is an Egyptian number.
const REGION: CountryCode = 'EG';
const EGYPT_PREFIX = /^(\+|00)20/;

export function normalizeContactPhone(input: string): string | null {
  const parsed = parsePhoneNumberFromString(westernDigits(input).trim(), REGION);
  return parsed != null && parsed.isValid() ? parsed.number : null;
}

// The field shows +20 itself, so a picked +20 or 0020 number keeps only its national part.
export function withoutEgyptPrefix(phone: string): string {
  const compact = westernDigits(phone).replace(/[\s-]/g, '');
  return EGYPT_PREFIX.test(compact) ? `0${compact.replace(EGYPT_PREFIX, '')}` : compact;
}

export function validateContact(
  draft: ContactDraft,
): { ok: true; value: ValidContact } | { ok: false; errors: ContactErrors } {
  const errors: ContactErrors = {};
  const name = draft.name.trim();
  if (name === '') errors.name = 'required';
  else if ([...name].length > contactNameMax) errors.name = 'tooLong';
  const phoneE164 = draft.phone.trim() === '' ? null : normalizeContactPhone(draft.phone);
  if (draft.phone.trim() === '') errors.phone = 'required';
  else if (phoneE164 == null) errors.phone = 'invalid';
  return phoneE164 == null || Object.keys(errors).length > 0
    ? { ok: false, errors }
    : { ok: true, value: { name, phoneE164 } };
}
