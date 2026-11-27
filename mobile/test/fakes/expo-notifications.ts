type Request = {
  identifier: string;
  content: { title: string; body: string; data: Record<string, unknown> };
  trigger: {
    type: string;
    date?: Date;
    hour?: number;
    minute?: number;
    weekday?: number;
    channelId?: string;
    delivery?: string;
  };
};

export const fakeNotifications = {
  scheduled: new Map<string, Request>(),
  calls: { scheduled: [] as string[], cancelled: [] as string[] },
  permission: 'granted' as 'granted' | 'denied' | 'undetermined',
  exactAlarm: true,
  channels: new Map<string, { name: string; importance: number }>(),
  lastResponse: null as unknown,
  refuse: new Set<string>(),
  reset() {
    this.refuse.clear();
    this.lastResponse = null;
    this.scheduled.clear();
    this.channels.clear();
    this.calls.scheduled = [];
    this.calls.cancelled = [];
    this.permission = 'granted';
    this.exactAlarm = true;
  },
};

export const SchedulableTriggerInputTypes = {
  DATE: 'date',
  DAILY: 'daily',
  WEEKLY: 'weekly',
} as const;
export const AndroidImportance = { HIGH: 4 } as const;
export const DEFAULT_ACTION_IDENTIFIER = 'expo.modules.notifications.actions.DEFAULT';

export async function getPermissionsAsync() {
  return {
    status: fakeNotifications.permission,
    granted: fakeNotifications.permission === 'granted',
  };
}

export async function requestPermissionsAsync() {
  if (fakeNotifications.permission === 'undetermined') fakeNotifications.permission = 'granted';
  return getPermissionsAsync();
}

export async function getExactAlarmPermissionsAsync() {
  return { granted: fakeNotifications.exactAlarm };
}

export async function requestExactAlarmPermissionsAsync() {
  return { granted: fakeNotifications.exactAlarm };
}

export async function setNotificationChannelAsync(
  id: string,
  channel: { name: string; importance: number },
) {
  fakeNotifications.channels.set(id, channel);
  return channel;
}

export async function getAllScheduledNotificationsAsync() {
  return [...fakeNotifications.scheduled.values()];
}

export async function cancelScheduledNotificationAsync(identifier: string) {
  fakeNotifications.calls.cancelled.push(identifier);
  fakeNotifications.scheduled.delete(identifier);
}

export async function scheduleNotificationAsync(request: Request) {
  if (fakeNotifications.refuse.has(request.identifier)) throw new Error('refused');
  fakeNotifications.calls.scheduled.push(request.identifier);
  fakeNotifications.scheduled.set(request.identifier, request);
  return request.identifier;
}

export function setNotificationHandler() {}

export async function cancelAllScheduledNotificationsAsync() {
  fakeNotifications.calls.cancelled.push(...fakeNotifications.scheduled.keys());
  fakeNotifications.scheduled.clear();
}

export function useLastNotificationResponse() {
  return fakeNotifications.lastResponse;
}

export function clearLastNotificationResponse() {}
