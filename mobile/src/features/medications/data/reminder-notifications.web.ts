import type { ReminderNotifications as NativeReminderNotifications } from './reminder-notifications';

export type { PermissionState, ReminderText } from './reminder-notifications';

export const REMINDER_CHANNEL_ID = 'medication-reminders';

export function showRemindersWhileOpen(): void {}

// Reminders come from the phone app; a browser schedules nothing.
export class ReminderNotifications implements Pick<
  NativeReminderNotifications,
  keyof NativeReminderNotifications
> {
  async permission() {
    return 'denied' as const;
  }

  async requestPermission() {
    return 'denied' as const;
  }

  async exactAlarmGranted() {
    return false;
  }

  async requestExactAlarm() {
    return false;
  }

  async reconcile() {}

  async cancelAll() {}
}
