import type { Db } from '@/core/db/db';
import { newId } from '@/core/db/ids';

import { DoseEventsRepository } from './dose-events-repository';
import { MedicationsRepository } from './medications-repository';
import type { ReminderNotifications } from './reminder-notifications';
import { ReminderScheduler } from './reminder-scheduler';

export type BackgroundRefreshDeps = {
  isSignedIn: () => Promise<boolean>;
  liveScheduler: () => Pick<ReminderScheduler, 'sync'> | null;
  openDatabase: () => Promise<{ db: Db; close: () => void } | null>;
  isMigrated: (db: Db) => boolean;
  notifications: ReminderNotifications;
  maxPending: number;
  now: () => Date;
};

export type BackgroundRefreshOutcome =
  'refreshedLive' | 'refreshed' | 'signedOut' | 'noDatabase' | 'notMigrated';

// Schema changes are left to the app's migration gate; a background run never writes the schema.
export async function refreshRemindersInBackground(
  deps: BackgroundRefreshDeps,
): Promise<BackgroundRefreshOutcome> {
  if (!(await deps.isSignedIn())) return 'signedOut';
  const live = deps.liveScheduler();
  if (live != null) {
    await live.sync();
    return 'refreshedLive';
  }
  const opened = await deps.openDatabase();
  if (opened == null) return 'noDatabase';
  try {
    if (!deps.isMigrated(opened.db)) return 'notMigrated';
    const scheduler = new ReminderScheduler(
      new MedicationsRepository(opened.db, newId, deps.now),
      new DoseEventsRepository(opened.db, newId, deps.now),
      deps.notifications,
      deps.now,
      deps.maxPending,
    );
    await scheduler.sync();
    return 'refreshed';
  } finally {
    opened.close();
  }
}
