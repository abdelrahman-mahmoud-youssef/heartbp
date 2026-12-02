const FALLBACK_REGION = 'EG';

export function defaultRegion(deviceRegion: string | null | undefined): string {
  const region = deviceRegion?.toUpperCase();
  return region != null && /^[A-Z]{2}$/.test(region) ? region : FALLBACK_REGION;
}

export function regionName(region: string, language: string): string {
  try {
    return new Intl.DisplayNames([language], { type: 'region' }).of(region) ?? region;
  } catch {
    return region;
  }
}
