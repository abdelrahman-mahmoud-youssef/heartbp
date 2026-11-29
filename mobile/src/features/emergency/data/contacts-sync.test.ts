import type { Db } from '@/core/db/db';
import { syncOutbox } from '@/core/db/sync-tables';
import { SessionManager, type SessionTokens, type TokenStore } from '@/core/network/session';
import { SyncEngine } from '@/core/network/sync-engine';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakeServer, json, type Call } from '../../../../test/fakes/fake-server';
import { maxEmergencyContacts } from '../domain/emergency-config';
import { ContactsRepository } from './contacts-repository';
import { emergencySyncEntities } from './sync-entities';

const tokens: SessionTokens = {
  patientId: 'patient-1',
  accessToken: 'access-1',
  accessExpiresAt: '2026-11-29T10:15:00Z',
  refreshToken: 'refresh-1',
  refreshExpiresAt: '2026-12-29T10:00:00Z',
};

class MemoryStore implements TokenStore {
  load = async () => tokens;
  save = async () => undefined;
  clear = async () => undefined;
}

const clock = new Date('2026-11-29T08:00:00Z');
let ids = 0;
const engines: SyncEngine[] = [];

async function setup(handle: (call: Call) => Response | Promise<Response>) {
  const db: Db = await createMigratedDb();
  const { api, calls } = fakeServer(handle);
  const session = new SessionManager(api, new MemoryStore());
  await session.load();
  const engine = new SyncEngine(db, session, emergencySyncEntities, {
    now: () => clock,
    afterPull: () => undefined,
  });
  engines.push(engine);
  const newId = () => `0193a1b2-0000-7000-8000-${String(++ids).padStart(12, '0')}`;
  return { db, engine, calls, contacts: new ContactsRepository(db, newId, () => clock) };
}

const emptyPull = () => json(200, { changes: [], next_cursor: 0, has_more: false });

function acceptAll(call: Call) {
  if (call.path !== '/v1/sync/push') return emptyPull();
  return json(200, {
    results: call.body.changes.map((c: any) => ({
      entity: c.entity,
      id: c.row.id,
      status: 'applied',
      row: { ...c.row, version: c.base_version + 1 },
    })),
  });
}

const pushes = (calls: Call[]) =>
  calls.filter((c) => c.path === '/v1/sync/push').flatMap((c) => c.body.changes);

beforeEach(() => {
  ids = 0;
});

afterEach(() => {
  engines.splice(0).forEach((engine) => engine.dispose());
});

test('a contact pushes with its E.164 number, and removing it sends a tombstone', async () => {
  const { db, engine, calls, contacts } = await setup(acceptAll);
  const id = contacts.add({ name: 'أحمد', phoneE164: '+201001234567' });
  await engine.run();
  contacts.remove(id!);
  await engine.run();

  expect(pushes(calls)).toEqual([
    {
      entity: 'emergency_contact',
      base_version: 0,
      row: {
        id,
        name: 'أحمد',
        phone_e164: '+201001234567',
        created_at: '2026-11-29T08:00:00.000Z',
        updated_at: '2026-11-29T08:00:00.000Z',
        deleted_at: null,
        version: 0,
      },
    },
    expect.objectContaining({
      base_version: 1,
      row: expect.objectContaining({ id, deleted_at: '2026-11-29T08:00:00.000Z' }),
    }),
  ]);
  expect(contacts.listQuery().all()).toEqual([]);
  expect(db.select().from(syncOutbox).all()).toEqual([]);
});

test('the list holds at most the maximum number of contacts', async () => {
  const { contacts } = await setup(acceptAll);
  for (let i = 0; i < maxEmergencyContacts; i++) {
    expect(contacts.add({ name: `Contact ${i}`, phoneE164: `+20100123456${i}` })).not.toBeNull();
  }
  expect(contacts.add({ name: 'One more', phoneE164: '+201001234599' })).toBeNull();
  expect(contacts.listQuery().all()).toHaveLength(maxEmergencyContacts);
});

test('a contact added on another phone arrives with a pull', async () => {
  const row = {
    id: '0193a1b2-0000-7000-8000-0000000000c1',
    name: 'Sara',
    phone_e164: '+12025550123',
    created_at: '2026-11-28T08:00:00Z',
    updated_at: '2026-11-28T08:00:00Z',
    deleted_at: null,
    version: 1,
  };
  const { engine, contacts } = await setup((call) =>
    call.path === '/v1/sync/push'
      ? acceptAll(call)
      : json(200, {
          changes: [{ entity: 'emergency_contact', row }],
          next_cursor: 5,
          has_more: false,
        }),
  );

  await engine.run();

  expect(contacts.listQuery().all()).toEqual([
    expect.objectContaining({ id: row.id, name: 'Sara', phoneE164: '+12025550123', version: 1 }),
  ]);
});
