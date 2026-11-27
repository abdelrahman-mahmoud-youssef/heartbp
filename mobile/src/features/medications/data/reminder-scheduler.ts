import { addDays, localDateOf } from '../domain/local-time';
import { occurrences } from '../domain/occurrences';
import { planReminders } from '../domain/reminder-plan';
import { SCHEDULING_HORIZON_DAYS } from '../domain/reminder-window';
import type { DoseEventsRepository } from './dose-events-repository';
import type { MedicationsRepository } from './medications-repository';
import type { ReminderNotifications } from './reminder-notifications';

export type ReminderLimit = { needed: number; limit: number };

export class ReminderScheduler {
  private running: Promise<void> | null = null;
  private rerun = false;
  private limitState: ReminderLimit;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly medications: MedicationsRepository,
    private readonly doses: DoseEventsRepository,
    private readonly notifications: ReminderNotifications,
    private readonly now: () => Date,
    private readonly maxPending: number,
  ) {
    this.limitState = { needed: 0, limit: maxPending };
  }

  getLimit = (): ReminderLimit => this.limitState;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  // One run at a time: two overlapping runs could schedule a reminder twice or cancel the wrong one.
  sync(): Promise<void> {
    if (this.running != null) {
      this.rerun = true;
      return this.running;
    }
    this.running = this.runUntilSettled().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async runUntilSettled(): Promise<void> {
    do {
      this.rerun = false;
      await this.runOnce();
    } while (this.rerun);
  }

  private async runOnce(): Promise<void> {
    const now = this.now();
    const today = localDateOf(now);
    const last = addDays(today, SCHEDULING_HORIZON_DAYS - 1);
    const active = this.medications.activeWithSchedules();
    this.doses.project(
      active.flatMap((medication) => occurrences(medication, medication.schedules, today, last)),
      today,
    );
    const plan = planReminders(
      active,
      this.doses.actedSlots(today),
      now,
      today,
      SCHEDULING_HORIZON_DAYS,
      this.maxPending,
    );
    await this.notifications.reconcile(plan.requests);
    if (plan.needed !== this.limitState.needed) {
      this.limitState = { needed: plan.needed, limit: plan.limit };
      this.listeners.forEach((listener) => listener());
    }
  }
}
