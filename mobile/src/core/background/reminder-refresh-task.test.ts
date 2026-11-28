import { openAppDatabaseInBackground } from '@/core/db/open-database';
import { SecureTokenStore, type SessionTokens } from '@/core/network/session';
import { liveScheduler } from '@/features/medications/data/live-scheduler';

import { fakeBackgroundTask } from '../../../test/fakes/expo-background-task';
import { fakeTaskManager } from '../../../test/fakes/expo-task-manager';
import {
  defineReminderRefreshTask,
  REMINDER_REFRESH_TASK,
  startReminderRefresh,
  stopReminderRefresh,
} from './reminder-refresh-task';

jest.mock('@/core/db/open-database', () => ({
  openAppDatabaseInBackground: jest.fn(async () => null),
}));

const Success = 1;
const Failed = 2;

const runTask = () =>
  fakeTaskManager.tasks.get(REMINDER_REFRESH_TASK)!({ data: null, error: null, executionInfo: {} });

beforeEach(() => {
  fakeTaskManager.reset();
  fakeBackgroundTask.reset();
});

test('the task reports success once the refresh finishes', async () => {
  const run = jest.fn().mockResolvedValue('refreshed');
  defineReminderRefreshTask(run);

  await expect(runTask()).resolves.toBe(Success);
  expect(run).toHaveBeenCalledTimes(1);
});

test('a failed refresh is reported to the system, not thrown', async () => {
  defineReminderRefreshTask(() => Promise.reject(new Error('database locked')));

  await expect(runTask()).resolves.toBe(Failed);
});

test('signing in registers the refresh at most every 12 hours, and signing out removes it', async () => {
  defineReminderRefreshTask(jest.fn());

  await startReminderRefresh();
  expect(fakeBackgroundTask.registered.get(REMINDER_REFRESH_TASK)).toEqual({
    minimumInterval: 720,
  });

  await stopReminderRefresh();
  expect(fakeBackgroundTask.registered.has(REMINDER_REFRESH_TASK)).toBe(false);
});

describe('the task as the app defines it', () => {
  beforeEach(() => {
    jest.mocked(openAppDatabaseInBackground).mockClear();
    jest.spyOn(SecureTokenStore.prototype, 'load').mockResolvedValue({} as SessionTokens);
  });

  afterEach(() => jest.restoreAllMocks());

  test('with the app in memory, it rebuilds through the live scheduler and opens nothing', async () => {
    const live = { sync: jest.fn().mockResolvedValue(undefined) };
    const detach = liveScheduler.attach(live);
    defineReminderRefreshTask();

    await expect(runTask()).resolves.toBe(Success);

    expect(live.sync).toHaveBeenCalledTimes(1);
    expect(openAppDatabaseInBackground).not.toHaveBeenCalled();
    detach();
  });

  test('with no app in memory, it opens its own connection', async () => {
    defineReminderRefreshTask();

    await expect(runTask()).resolves.toBe(Success);

    expect(openAppDatabaseInBackground).toHaveBeenCalledTimes(1);
  });
});
