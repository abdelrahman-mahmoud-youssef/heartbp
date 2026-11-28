import { getLocales } from 'expo-localization';

import { readSetting, settingsStorage, type SettingsStorage } from '@/core/settings';

import { normalizeEmergencyNumber, suggestedEmergencyNumber } from '../domain/emergency-numbers';

const KEY = 'heartbp.emergencyNumber';

export type EmergencyNumber = {
  number: string | null;
  confirmed: boolean;
  suggested: string | null;
};

// Read without the database or the network, so the emergency screen can always show it.
export function readEmergencyNumber(
  storage: SettingsStorage = settingsStorage,
  region: () => string | null = () => getLocales()[0]?.regionCode ?? null,
): EmergencyNumber {
  const suggested = suggestedEmergencyNumber(region());
  const stored = readSetting(storage, KEY);
  const confirmed = stored == null ? null : normalizeEmergencyNumber(stored);
  return confirmed == null
    ? { number: suggested, confirmed: false, suggested }
    : { number: confirmed, confirmed: true, suggested };
}

export function confirmEmergencyNumber(
  number: string,
  storage: SettingsStorage = settingsStorage,
): void {
  storage.setItemSync(KEY, number);
}
