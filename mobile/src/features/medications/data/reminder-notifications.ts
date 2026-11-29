import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { deviceTimeZone } from '@/core/device-time-zone';

import type { ReminderRequest, ReminderTrigger } from '../domain/reminder-plan';

export const REMINDER_CHANNEL_ID = 'medication-reminders';

export type ReminderText = {
  title: string;
  body: string;
  measureTitle: string;
  measureBody: string;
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

  constructor(
    private readonly text: () => ReminderText,
    private readonly timeZone: () => string = deviceTimeZone,
  ) {}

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

  // Each notification stores a signature of its trigger, delivery and wording, so exactly the changed ones are redone.
  async reconcile(requests: readonly ReminderRequest[]): Promise<void> {
    const generation = this.generation;
    if ((await this.permission()) !== 'granted') return;
    await this.ensureChannel();
    const delivery = (await this.exactAlarmGranted()) ? 'alarmClock' : 'bestEffort';
    const zone = this.timeZone();
    const wording = this.text().title;
    const wanted = new Map(
      requests.map((r) => [r.id, { request: r, signature: signature(r, delivery, zone, wording) }]),
    );
    const all = await Notifications.getAllScheduledNotificationsAsync();
    const current = new Set(
      all
        .filter((n) => wanted.get(n.identifier)?.signature === n.content.data?.signature)
        .map((n) => n.identifier),
    );

    for (const n of all) {
      if (!current.has(n.identifier)) {
        await Notifications.cancelScheduledNotificationAsync(n.identifier);
      }
    }
    const text = this.text();
    for (const { request, signature: sig } of wanted.values()) {
      if (current.has(request.id)) continue;
      if (generation !== this.generation) return;
      // One reminder the OS refuses must not leave every later one unscheduled.
      await Notifications.scheduleNotificationAsync({
        identifier: request.id,
        content:
          request.purpose === 'measure'
            ? {
                title: text.measureTitle,
                body: text.measureBody,
                data: { purpose: 'measure', timeOfDay: request.timeOfDay, signature: sig },
              }
            : {
                title: text.title,
                body: text.body,
                data: {
                  medicationId: request.medicationId,
                  timeOfDay: request.timeOfDay,
                  ...(request.scheduledLocal != null && { scheduledLocal: request.scheduledLocal }),
                  signature: sig,
                },
              },
        trigger: toTrigger(request.trigger, delivery),
      }).catch(() => undefined);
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

type Delivery = 'alarmClock' | 'bestEffort';

// Android keeps a repeating alarm's absolute time after a zone change, so the zone is part of it.
// The wording is part of it so a language change redoes notifications already scheduled in the old one.
function signature(
  request: ReminderRequest,
  delivery: Delivery,
  zone: string,
  wording: string,
): string {
  const t = request.trigger;
  return t.kind === 'date'
    ? `date:${t.at.toISOString()}:${delivery}:${wording}`
    : `${JSON.stringify(t)}:${zone}:${delivery}:${wording}`;
}

function toTrigger(
  trigger: ReminderTrigger,
  delivery: Delivery,
): Notifications.NotificationTriggerInput {
  const common = { channelId: REMINDER_CHANNEL_ID, delivery };
  switch (trigger.kind) {
    case 'daily':
      return {
        ...common,
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: trigger.hour,
        minute: trigger.minute,
      };
    case 'weekly':
      return {
        ...common,
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday: trigger.weekday,
        hour: trigger.hour,
        minute: trigger.minute,
      };
    case 'date':
      return { ...common, type: Notifications.SchedulableTriggerInputTypes.DATE, date: trigger.at };
  }
}
