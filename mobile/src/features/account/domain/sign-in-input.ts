export const CODE_LENGTH = 6;

const MIN_PHONE_DIGITS = 6;
const MAX_PHONE_DIGITS = 15;

export type PhoneResult =
  { ok: true; phone: string } | { ok: false; error: 'required' | 'invalid' };
export type CodeResult = { ok: true; code: string } | { ok: false; error: 'invalid' };

// Keyboards set to Arabic type Arabic-Indic or Extended Arabic-Indic digits.
export function westernDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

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
