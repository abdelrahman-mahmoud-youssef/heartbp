export type Fix = { latitude: number; longitude: number; at: Date };

// Five decimals is about a metre: enough to find someone, no false precision.
export function mapLink({ latitude, longitude }: Fix): string {
  return `https://maps.google.com/?q=${latitude.toFixed(5)},${longitude.toFixed(5)}`;
}

export function minutesOld(fix: Fix, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - fix.at.getTime()) / 60_000));
}
