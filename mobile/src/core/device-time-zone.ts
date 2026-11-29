import { getCalendars } from 'expo-localization';

const isIana = (zone: unknown): zone is string =>
  typeof zone === 'string' && (zone === 'UTC' || /^[A-Za-z_]+\/[A-Za-z0-9_+\-/]+$/.test(zone));

// The server accepts IANA names only, and a reading must save even when neither source has one.
export function deviceTimeZone(
  intl: () => unknown = () => Intl.DateTimeFormat().resolvedOptions().timeZone,
  native: () => unknown = () => getCalendars()[0]?.timeZone,
): string {
  const fromIntl = intl();
  if (isIana(fromIntl)) return fromIntl;
  const fromNative = native();
  return isIana(fromNative) ? fromNative : 'UTC';
}
