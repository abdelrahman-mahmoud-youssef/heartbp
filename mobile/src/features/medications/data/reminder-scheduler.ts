import { addDays, localDateOf } from '../domain/local-time';
import { occurrences } from '../domain/occurrences';
import { SCHEDULING_HORIZON_DAYS } from '../domain/reminder-window';
import type { DoseEventsRepository } from './dose-events-repository';
import type { MedicationsRepository } from './medications-repository';
import type { ReminderNotifications } from './reminder-notifications';

export class ReminderScheduler {
  private running: Promise<void> | null = null;
  private rerun = false;

  constructor(
    private readonly medications: MedicationsRepository,
    private readonly doses: DoseEventsRepository,
    private readonly notifications: ReminderNotifications,
    private readonly now: () => Date,
    private readonly maxPending: number,
  ) {}

  // One run at a time: two overlapping runs could schedule a dose twice or cancel the wrong one.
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
    const today = localDateOf(this.now());
    const last = addDays(today, SCHEDULING_HORIZON_DAYS - 1);
    const desired = this.medications
      .activeWithSchedules()
      .flatMap((medication) => occurrences(medication, medication.schedules, today, last));
    const { retimed } = this.doses.project(desired, today);
    await this.notifications.reconcile(this.doses.upcoming(this.maxPending), new Set(retimed));
  }
}
