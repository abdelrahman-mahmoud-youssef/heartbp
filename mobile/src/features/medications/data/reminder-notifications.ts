import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { UpcomingDose } from './dose-events-repository';

export const REMINDER_CHANNEL_ID = 'medication-reminders';

export type ReminderText = {
  title: string;
  body: string;
  channelName: string;
  channelDescription: string;
};

export type PermissionState = 'granted' | 'denied' | 'undetermined';

export function showRemindersWhileOpen(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export class ReminderNotifications {
  private generation = 0;

  constructor(private readonly text: () => ReminderText) {}

  async permission(): Promise<PermissionState> {
    const { status } = await Notifications.getPermissionsAsync();
    return status === 'granted' || status === 'denied' ? status : 'undetermined';
  }

  // Android 13 only shows the permission prompt once a channel exists.
  async requestPermission(): Promise<PermissionState> {
    await this.ensureChannel();
    await Notifications.requestPermissionsAsync();
    return this.permission();
  }

  async exactAlarmGranted(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;
    return (await Notifications.getExactAlarmPermissionsAsync()).granted;
  }

  async requestExactAlarm(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;
    return (await Notifications.requestExactAlarmPermissionsAsync()).granted;
  }

  // Scheduled notifications are matched to dose events by identifier, so only differences change.
  async reconcile(desired: readonly UpcomingDose[], retimed: ReadonlySet<string>): Promise<void> {
    const generation = this.generation;
    if ((await this.permission()) !== 'granted') return;
    await this.ensureChannel();
    const delivery = (await this.exactAlarmGranted()) ? 'alarmClock' : 'bestEffort';
    const wanted = new Map(desired.map((dose) => [dose.id, dose]));
    const all = await Notifications.getAllScheduledNotificationsAsync();
    const scheduled = new Set(all.map((n) => n.identifier));
    const current = new Set(
      all.filter((n) => n.content.data?.delivery === delivery).map((n) => n.identifier),
    );

    for (const id of scheduled) {
      if (!wanted.has(id) || retimed.has(id) || !current.has(id)) {
        await Notifications.cancelScheduledNotificationAsync(id);
      }
    }
    const { title, body } = this.text();
    for (const dose of desired) {
      if (current.has(dose.id) && !retimed.has(dose.id)) continue;
      if (generation !== this.generation) return;
      await Notifications.scheduleNotificationAsync({
        identifier: dose.id,
        content: { title, body, data: { doseEventId: dose.id, delivery } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: dose.scheduledAt,
          channelId: REMINDER_CHANNEL_ID,
          delivery,
        },
      });
    }
  }

  // A reconcile still running for the ended session stops before scheduling anything more.
  async cancelAll(): Promise<void> {
    this.generation += 1;
    await Notifications.cancelAllScheduledNotificationsAsync();
  }

  private async ensureChannel(): Promise<void> {
    if (Platform.OS !== 'android') return;
    const { channelName, channelDescription } = this.text();
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: channelName,
      description: channelDescription,
      // eslint-disable-next-line import/namespace -- re-exported through export * from a compiled enum the plugin cannot parse
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
}
