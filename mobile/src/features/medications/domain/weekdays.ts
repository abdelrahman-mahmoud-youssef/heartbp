export const EVERY_DAY = 0b1111111;

export const weekdayNumbers = [0, 1, 2, 3, 4, 5, 6] as const;

export function weekdayMask(days: readonly number[]): number {
  return days.reduce((mask, day) => mask | (1 << day), 0);
}

export function weekdaysOf(mask: number): number[] {
  return weekdayNumbers.filter((day) => includesWeekday(mask, day));
}

export function includesWeekday(mask: number, weekday: number): boolean {
  return (mask & (1 << weekday)) !== 0;
}
