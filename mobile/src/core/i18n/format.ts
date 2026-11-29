import type { Language } from './language';

// Decided: Western digits in every language. Hermes ignores numberingSystem in DateTimeFormat on iOS,
// so every result is also mapped to Western digits.
export function westernDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

const locale = (language: Language) => `${language}-u-nu-latn`;

export function formatTime(timeOfDay: string, language: Language): string {
  const [hours, minutes] = timeOfDay.split(':').map(Number);
  const format = new Intl.DateTimeFormat(locale(language), {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    numberingSystem: 'latn',
    timeZone: 'UTC',
  });
  return westernDigits(format.format(Date.UTC(2000, 0, 1, hours, minutes)));
}

export function formatDate(localDate: string, language: Language): string {
  const [year, month, day] = localDate.split('-').map(Number);
  const format = new Intl.DateTimeFormat(locale(language), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    numberingSystem: 'latn',
    timeZone: 'UTC',
  });
  return westernDigits(format.format(Date.UTC(year, month - 1, day)));
}

function utcDate(localDate: string): number {
  const [year, month, day] = localDate.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

export function formatWeekdayShort(localDate: string, language: Language): string {
  const format = new Intl.DateTimeFormat(locale(language), {
    weekday: 'short',
    numberingSystem: 'latn',
    timeZone: 'UTC',
  });
  return westernDigits(format.format(utcDate(localDate)));
}

export function formatDayMonth(localDate: string, language: Language): string {
  const format = new Intl.DateTimeFormat(locale(language), {
    day: 'numeric',
    month: 'short',
    numberingSystem: 'latn',
    timeZone: 'UTC',
  });
  return westernDigits(format.format(utcDate(localDate)));
}

export function formatList(items: readonly string[], language: Language): string {
  return items.join(language === 'ar' ? '، ' : ', ');
}

export function formatNumber(value: number, language: Language): string {
  return westernDigits(
    new Intl.NumberFormat(locale(language), { numberingSystem: 'latn' }).format(value),
  );
}
