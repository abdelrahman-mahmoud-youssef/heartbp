import type { ReminderScheduler } from './reminder-scheduler';

type Rebuilder = Pick<ReminderScheduler, 'sync'>;

// A background task runs outside the React tree, so the app hands over the scheduler it is using.
let live: Rebuilder | null = null;

export const liveScheduler = {
  attach(scheduler: Rebuilder): () => void {
    live = scheduler;
    return () => {
      if (live === scheduler) live = null;
    };
  },
  current(): Rebuilder | null {
    return live;
  },
};
