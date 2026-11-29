import { asc, eq, isNull } from 'drizzle-orm';

import type { Db } from '@/core/db/db';
import { enqueue } from '@/core/db/outbox';

import type { ValidContact } from '../domain/contact-input';
import { maxEmergencyContacts } from '../domain/emergency-config';
import { EMERGENCY_CONTACT } from './sync-entities';
import { emergencyContacts } from './tables';

export type EmergencyContact = typeof emergencyContacts.$inferSelect;

export class ContactsRepository {
  constructor(
    private readonly db: Db,
    private readonly newId: () => string,
    private readonly now: () => Date,
  ) {}

  listQuery() {
    return this.db
      .select()
      .from(emergencyContacts)
      .where(isNull(emergencyContacts.deletedAt))
      .orderBy(asc(emergencyContacts.createdAt));
  }

  add(input: ValidContact): string | null {
    const id = this.newId();
    const now = this.now();
    let added = false;
    this.db.transaction((tx) => {
      const count = tx
        .select({ id: emergencyContacts.id })
        .from(emergencyContacts)
        .where(isNull(emergencyContacts.deletedAt))
        .all().length;
      if (count >= maxEmergencyContacts) return;
      tx.insert(emergencyContacts)
        .values({ id, ...input, createdAt: now, updatedAt: now })
        .run();
      enqueue(tx, EMERGENCY_CONTACT, id, 0);
      added = true;
    });
    return added ? id : null;
  }

  remove(id: string): void {
    const now = this.now();
    this.db.transaction((tx) => {
      const row = tx.select().from(emergencyContacts).where(eq(emergencyContacts.id, id)).get();
      if (row == null || row.deletedAt != null) return;
      tx.update(emergencyContacts)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(emergencyContacts.id, id))
        .run();
      enqueue(tx, EMERGENCY_CONTACT, id, row.version);
    });
  }
}
