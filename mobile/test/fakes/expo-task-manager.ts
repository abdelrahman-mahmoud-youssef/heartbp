type Executor = (body: {
  data: unknown;
  error: unknown;
  executionInfo: unknown;
}) => Promise<unknown>;

export const fakeTaskManager = {
  tasks: new Map<string, Executor>(),
  reset() {
    this.tasks.clear();
  },
};

export function defineTask(name: string, executor: Executor): void {
  fakeTaskManager.tasks.set(name, executor);
}

export function isTaskDefined(name: string): boolean {
  return fakeTaskManager.tasks.has(name);
}
