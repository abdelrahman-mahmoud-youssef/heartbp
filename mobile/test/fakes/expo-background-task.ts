import { fakeTaskManager } from './expo-task-manager';

export const BackgroundTaskResult = { Success: 1, Failed: 2 } as const;

export const fakeBackgroundTask = {
  registered: new Map<string, { minimumInterval?: number }>(),
  reset() {
    this.registered.clear();
  },
};

export async function registerTaskAsync(
  name: string,
  options: { minimumInterval?: number } = {},
): Promise<void> {
  if (!fakeTaskManager.tasks.has(name)) throw new Error(`Task '${name}' is not defined.`);
  if (!fakeBackgroundTask.registered.has(name)) fakeBackgroundTask.registered.set(name, options);
}

export async function unregisterTaskAsync(name: string): Promise<void> {
  fakeBackgroundTask.registered.delete(name);
}
