import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { useData } from '@/core/data-services';
import type { SyncState } from '@/core/network/sync-engine';

import { measuringReminderTime, setMeasuringReminderTime } from '../data/measuring-reminder';
import type { PermissionState } from '../data/reminder-notifications';
import { addDays, localDateOf, type LocalDate } from '../domain/local-time';
import {
  validateMedication,
  type MedicationDraft,
  type MedicationErrors,
} from '../domain/medication-input';

export const HISTORY_DAYS = 30;

// Tab screens stay mounted, so the date is rechecked at midnight and on return to the foreground.
export function useToday(): LocalDate {
  const [today, setToday] = useState(() => localDateOf(new Date()));
  useEffect(() => {
    const update = () => setToday(localDateOf(new Date()));
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    const timer = setTimeout(update, midnight.getTime() - now.getTime());
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') update();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [today]);
  return today;
}

export function useTodayDoses(date: LocalDate) {
  const { doses } = useData();
  return useLiveQuery(doses.todayQuery(date), [date]);
}

// A reminder tapped late can point at a dose from another day; Today shows it too.
export function useSlotDose(slot: string | undefined) {
  const { doses } = useData();
  const [medicationId = '', scheduledLocal = ''] = slot?.split('|') ?? [];
  return useLiveQuery(doses.slotQuery(medicationId, scheduledLocal), [slot]);
}

export function useDoseHistory(today: LocalDate, days: number = HISTORY_DAYS) {
  const { doses } = useData();
  return useLiveQuery(doses.historyQuery(addDays(today, -days), new Date()), [today, days]);
}

export function useMedicationList() {
  const { medications } = useData();
  const list = useLiveQuery(medications.listQuery());
  const schedules = useLiveQuery(medications.schedulesQuery());
  return { medications: list.data, schedules: schedules.data };
}

function useAfterChange() {
  const { scheduler, syncEngine } = useData();
  return useCallback(() => {
    void scheduler.sync();
    syncEngine.refreshCounts();
    syncEngine.kick();
  }, [scheduler, syncEngine]);
}

export function useMarkDose() {
  const { doses } = useData();
  const afterChange = useAfterChange();
  return useCallback(
    (id: string, status: 'taken' | 'skipped') => {
      const marked = doses.mark(id, status);
      if (marked) afterChange();
      return marked;
    },
    [doses, afterChange],
  );
}

export function useSaveMedication() {
  const { medications } = useData();
  const afterChange = useAfterChange();
  return useCallback(
    (
      id: string | undefined,
      draft: MedicationDraft,
    ): { ok: true } | { ok: false; errors: MedicationErrors } => {
      const result = validateMedication(draft);
      if (!result.ok) return result;
      if (id == null) medications.create(result.value);
      else medications.update(id, result.value);
      afterChange();
      return { ok: true };
    },
    [medications, afterChange],
  );
}

export function useStopMedication() {
  const { medications } = useData();
  const afterChange = useAfterChange();
  return useCallback(
    (id: string) => {
      medications.stop(id);
      afterChange();
    },
    [medications, afterChange],
  );
}

export function useMedication(id: string | undefined) {
  const { medications } = useData();
  const [medication] = useState(() => (id == null ? undefined : medications.get(id)));
  return medication;
}

export function useSyncState(): SyncState {
  const { syncEngine } = useData();
  return useSyncExternalStore(syncEngine.subscribe, syncEngine.getState);
}

export function useReminderLimit() {
  const { scheduler } = useData();
  return useSyncExternalStore(scheduler.subscribe, scheduler.getLimit);
}

export function useRetryFailedSync() {
  const { syncEngine } = useData();
  return useCallback(() => syncEngine.retryFailed(), [syncEngine]);
}

export type ReminderPermission = { notifications: PermissionState; exactAlarm: boolean };

// Rechecked on return to the foreground: the patient may have changed it in system settings.
export function useReminderPermission() {
  const { notifications, scheduler } = useData();
  const [permission, setPermission] = useState<ReminderPermission | null>(null);

  const read = useCallback(
    async (): Promise<ReminderPermission> => ({
      notifications: await notifications.permission(),
      exactAlarm: await notifications.exactAlarmGranted(),
    }),
    [notifications],
  );
  const refresh = useCallback(async () => setPermission(await read()), [read]);

  useEffect(() => {
    let active = true;
    const load = () =>
      void read().then((value) => {
        if (active) setPermission(value);
      });
    load();
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') load();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [read]);

  const requestNotifications = useCallback(async () => {
    const result = await notifications.requestPermission();
    await refresh();
    if (result === 'granted') await scheduler.sync();
    return result;
  }, [notifications, refresh, scheduler]);

  const requestExactAlarm = useCallback(async () => {
    const granted = await notifications.requestExactAlarm();
    await refresh();
    if (granted) await scheduler.sync();
    return granted;
  }, [notifications, refresh, scheduler]);

  return { permission, requestNotifications, requestExactAlarm };
}

// The optional daily reminder to measure blood pressure; changing it reschedules the whole plan.
export function useMeasuringReminder(): [string | null, (time: string | null) => void] {
  const { scheduler } = useData();
  const [time, setTime] = useState(() => measuringReminderTime());
  const change = useCallback(
    (next: string | null) => {
      setMeasuringReminderTime(next);
      setTime(next);
      void scheduler.sync();
    },
    [scheduler],
  );
  return [time, change];
}
