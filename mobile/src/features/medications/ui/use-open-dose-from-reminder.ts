import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { addDays, localDateOf, splitTime } from '../domain/local-time';

// iOS reports the fire date in seconds, Android in milliseconds.
const toMilliseconds = (date: number) => (date < 1e12 ? date * 1000 : date);

// A repeating reminder has no dose ID; one delivered after midnight belongs to the previous day.
export function slotForReminder(medicationId: string, timeOfDay: string, firedAt: Date): string {
  const { hours, minutes } = splitTime(timeOfDay);
  const lateByMinutes = firedAt.getHours() * 60 + firedAt.getMinutes() - (hours * 60 + minutes);
  const day = lateByMinutes < -60 ? addDays(localDateOf(firedAt), -1) : localDateOf(firedAt);
  return `${medicationId}|${day}T${timeOfDay}`;
}

export function useOpenDoseFromReminder(): void {
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (response == null || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
      return;
    }
    const { request, date } = response.notification;
    const data = request.content.data ?? {};
    const key = `${request.identifier}|${date}`;
    if (handled.current === key) return;
    if (data.purpose === 'measure') {
      handled.current = key;
      router.navigate('/reading/new');
      return;
    }
    if (typeof data.medicationId !== 'string') return;
    handled.current = key;
    const slot =
      typeof data.scheduledLocal === 'string'
        ? `${data.medicationId}|${data.scheduledLocal}`
        : slotForReminder(
            data.medicationId,
            String(data.timeOfDay),
            new Date(toMilliseconds(date)),
          );
    router.navigate({ pathname: '/', params: { slot } });
  }, [response]);
}
