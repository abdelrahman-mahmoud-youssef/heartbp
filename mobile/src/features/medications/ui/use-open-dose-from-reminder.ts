import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

export function useOpenDoseFromReminder(): void {
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (response == null || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
      return;
    }
    const { identifier, content } = response.notification.request;
    const dose = content.data?.doseEventId;
    if (typeof dose !== 'string' || handled.current === identifier) return;
    handled.current = identifier;
    router.navigate({ pathname: '/', params: { dose } });
  }, [response]);
}
