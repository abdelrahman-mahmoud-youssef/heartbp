import type { SyncEntity } from '@/core/network/sync-engine';
import { decodeSynced, syncedWire, upsertEntity } from '@/core/network/sync-entity';
import { string } from '@/core/network/wire';

import { emergencyContacts } from './tables';

export const EMERGENCY_CONTACT = 'emergency_contact';

export const emergencySyncEntities: readonly SyncEntity[] = [
  upsertEntity<typeof emergencyContacts.$inferSelect>({
    name: EMERGENCY_CONTACT,
    table: emergencyContacts,
    toWire: (row) => ({
      id: row.id,
      name: row.name,
      phone_e164: row.phoneE164,
      ...syncedWire(row),
    }),
    fromWire: (o, path) => ({
      id: string(o, 'id', path),
      name: string(o, 'name', path),
      phoneE164: string(o, 'phone_e164', path),
      ...decodeSynced(o, path),
    }),
  }),
];
