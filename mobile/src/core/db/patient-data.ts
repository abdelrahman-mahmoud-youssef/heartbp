import { count } from 'drizzle-orm';

import type { Db } from './db';
import { bpReadings, bpTargets, doseEvents, emergencyContacts, medications } from './schema';

export function hasPatientData(db: Db): boolean {
  return [bpReadings, bpTargets, medications, doseEvents, emergencyContacts].some(
    (table) => (db.select({ n: count() }).from(table).get()?.n ?? 0) > 0,
  );
}
