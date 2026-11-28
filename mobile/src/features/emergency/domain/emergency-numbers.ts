import { westernDigits } from '@/core/i18n/format';

// heartbp-clinical-safety §9: one sourced entry per country; a region without one starts empty.
const AMBULANCE_BY_REGION: Readonly<Record<string, { number: string; source: string }>> = {
  EG: {
    number: '123',
    source:
      'UK FCDO, Egypt travel advice, health: https://www.gov.uk/foreign-travel-advice/egypt/health',
  },
};

export function suggestedEmergencyNumber(regionCode: string | null | undefined): string | null {
  return regionCode == null
    ? null
    : (AMBULANCE_BY_REGION[regionCode.toUpperCase()]?.number ?? null);
}

// What the patient typed, as the digits the dialer gets.
export function normalizeEmergencyNumber(text: string): string | null {
  const compact = westernDigits(text).replace(/[\s-]/g, '');
  return /^\+?\d{2,15}$/.test(compact) ? compact : null;
}

export function dialUrl(number: string | null): string {
  return number == null ? 'tel:' : `tel:${number}`;
}
