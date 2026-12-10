import type { Fix } from '@/core/location';

// Five decimals is about a metre: enough to find someone, no false precision.
export function mapLink({ latitude, longitude }: Fix): string {
  return `https://maps.google.com/?q=${latitude.toFixed(5)},${longitude.toFixed(5)}`;
}
