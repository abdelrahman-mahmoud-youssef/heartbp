import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { migrationsApplied } from '@/core/db/migrations-applied';
import { openAppDatabaseInBackground } from '@/core/db/open-database';
import i18n from '@/core/i18n/i18n';
import { reminderText } from '@/core/i18n/reminder-text';
import { SecureTokenStore } from '@/core/network/session';
import { refreshRemindersInBackground } from '@/features/medications/data/background-reminder-refresh';
import { liveScheduler } from '@/features/medications/data/live-scheduler';
import { ReminderNotifications } from '@/features/medications/data/reminder-notifications';
import {
  MAX_PENDING_REMINDERS_ANDROID,
  MAX_PENDING_REMINDERS_IOS,
} from '@/features/medications/domain/reminder-window';

import migrations from '../../../drizzle/migrations';

export const REMINDER_REFRESH_TASK = 'heartbp-reminder-refresh';

// Inexact: Android waits for a network connection, iOS often runs it overnight or not at all.
const MINIMUM_INTERVAL_MINUTES = 12 * 60;

export function defineReminderRefreshTask(
  run: () => Promise<unknown> = refreshFromLocalCopy,
): void {
  TaskManager.defineTask(REMINDER_REFRESH_TASK, async () => {
    try {
      await run();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export function startReminderRefresh(): Promise<void> {
  return BackgroundTask.registerTaskAsync(REMINDER_REFRESH_TASK, {
    minimumInterval: MINIMUM_INTERVAL_MINUTES,
  });
}

export function stopReminderRefresh(): Promise<void> {
  return BackgroundTask.unregisterTaskAsync(REMINDER_REFRESH_TASK);
}

function refreshFromLocalCopy() {
  return refreshRemindersInBackground({
    isSignedIn: async () => (await new SecureTokenStore().load()) != null,
    liveScheduler: liveScheduler.current,
    openDatabase: async () => {
      const db = await openAppDatabaseInBackground();
      return db == null ? null : { db, close: () => db.$client.closeSync() };
    },
    isMigrated: (db) => migrationsApplied(db, migrations.journal),
    notifications: new ReminderNotifications(reminderText(i18n)),
    maxPending: Platform.OS === 'ios' ? MAX_PENDING_REMINDERS_IOS : MAX_PENDING_REMINDERS_ANDROID,
    now: () => new Date(),
  });
}
