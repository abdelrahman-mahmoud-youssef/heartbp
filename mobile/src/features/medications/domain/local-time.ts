export type LocalDate = string;
export type TimeOfDay = string;
export type LocalDateTime = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function localDateOf(instant: Date): LocalDate {
  return `${instant.getFullYear()}-${pad(instant.getMonth() + 1)}-${pad(instant.getDate())}`;
}

export function isLocalDate(value: string): value is LocalDate {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = parts(value);
  const date = new Date(y, m - 1, d, 12);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const [y, m, d] = parts(date);
  return localDateOf(new Date(y, m - 1, d + days, 12));
}

export function weekdayOf(date: LocalDate): number {
  const [y, m, d] = parts(date);
  return new Date(y, m - 1, d, 12).getDay();
}

export function localDateTime(date: LocalDate, time: TimeOfDay): LocalDateTime {
  return `${date}T${time}`;
}

// Wall-clock time, so 08:00 stays 08:00 across DST; a skipped time (Egypt 00:00 in spring) falls forward.
export function toInstant(local: LocalDateTime): Date {
  const [date, time] = local.split('T');
  const [y, m, d] = parts(date);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm);
}

export function timeOfDay(hours: number, minutes: number): TimeOfDay {
  return `${pad(hours)}:${pad(minutes)}`;
}

export function splitTime(time: TimeOfDay): { hours: number; minutes: number } {
  const [hours, minutes] = time.split(':').map(Number);
  return { hours, minutes };
}

function parts(date: LocalDate): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y, m, d];
}
