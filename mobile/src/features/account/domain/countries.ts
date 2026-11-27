export type Country = { region: string; callingCode: string | null };

// Calling codes from the ITU-T E.164 list of assigned country codes. Display only: the server
// normalizes the number from the region.
const CALLING_CODES: Record<string, string> = {
  EG: '20',
  SA: '966',
  AE: '971',
  KW: '965',
  QA: '974',
  BH: '973',
  OM: '968',
  JO: '962',
  LB: '961',
  SY: '963',
  IQ: '964',
  PS: '970',
  YE: '967',
  SD: '249',
  LY: '218',
  TN: '216',
  DZ: '213',
  MA: '212',
  MR: '222',
  SO: '252',
  DJ: '253',
  KM: '269',
};

const FALLBACK_REGION = 'EG';

export function countryOf(region: string): Country {
  return { region, callingCode: CALLING_CODES[region] ?? null };
}

export function defaultCountry(deviceRegion: string | null | undefined): Country {
  const region = deviceRegion?.toUpperCase();
  return countryOf(region != null && /^[A-Z]{2}$/.test(region) ? region : FALLBACK_REGION);
}

// The device's own region stays selectable even when it is not in the list.
export function countryChoices(current: Country): Country[] {
  const listed = Object.keys(CALLING_CODES).map(countryOf);
  return listed.some((c) => c.region === current.region) ? listed : [current, ...listed];
}

export function regionName(region: string, language: string): string {
  try {
    return new Intl.DisplayNames([language], { type: 'region' }).of(region) ?? region;
  } catch {
    return region;
  }
}
