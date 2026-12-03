import { westernDigits } from '@/core/i18n/format';

// heartbp-clinical-safety §9: one sourced entry per country. HeartBP serves Egypt, so a region
// without an entry (a browser often reports US or GB) gets Egypt's number for the patient to confirm.
const DEFAULT_REGION = 'EG';
const AMBULANCE_BY_REGION: Readonly<Record<string, { number: string; source: string }>> = {
  EG: {
    number: '123',
    source:
      'UK FCDO, Egypt travel advice, health: https://www.gov.uk/foreign-travel-advice/egypt/health',
  },
};

export function suggestedEmergencyNumber(regionCode: string | null | undefined): string {
  const entry = regionCode == null ? undefined : AMBULANCE_BY_REGION[regionCode.toUpperCase()];
  return (entry ?? AMBULANCE_BY_REGION[DEFAULT_REGION]).number;
}

// What the patient typed, as the digits the dialer gets.
export function normalizeEmergencyNumber(text: string): string | null {
  const compact = westernDigits(text).replace(/[\s-]/g, '');
  return /^\+?\d{2,15}$/.test(compact) ? compact : null;
}

export function dialUrl(number: string): string {
  return `tel:${number}`;
}
