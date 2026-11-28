import { readSetting, settingsStorage, type SettingsStorage } from '@/core/settings';

const KEY = 'heartbp.measuringReminderTime';

export function measuringReminderTime(storage: SettingsStorage = settingsStorage): string | null {
  const value = readSetting(storage, KEY);
  return value != null && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
}

export function setMeasuringReminderTime(
  time: string | null,
  storage: SettingsStorage = settingsStorage,
): void {
  if (time == null) storage.removeItemSync(KEY);
  else storage.setItemSync(KEY, time);
}
