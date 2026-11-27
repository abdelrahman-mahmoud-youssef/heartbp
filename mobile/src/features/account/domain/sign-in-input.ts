import { westernDigits } from '@/core/i18n/format';

export const CODE_LENGTH = 6;

const MIN_PHONE_DIGITS = 6;
const MAX_PHONE_DIGITS = 15;

export type PhoneResult =
  { ok: true; phone: string } | { ok: false; error: 'required' | 'invalid' };
export type CodeResult = { ok: true; code: string } | { ok: false; error: 'invalid' };

export function validatePhone(raw: string): PhoneResult {
  const compact = westernDigits(raw).replace(/[\s\-().‎‏⁦-⁩]/g, '');
  if (compact === '') return { ok: false, error: 'required' };
  const match = /^(\+?)(\d+)$/.exec(compact);
  if (match == null || match[2].length < MIN_PHONE_DIGITS || match[2].length > MAX_PHONE_DIGITS) {
    return { ok: false, error: 'invalid' };
  }
  return { ok: true, phone: compact };
}

export function validateCode(raw: string): CodeResult {
  const code = westernDigits(raw).replace(/\s/g, '');
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code)
    ? { ok: true, code }
    : { ok: false, error: 'invalid' };
}
