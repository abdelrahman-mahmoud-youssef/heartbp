import { auditEvents } from '@/core/audit/audit-events';
import { AuditLog } from '@/core/audit/audit-log';
import type { Db } from '@/core/db/db';
import { syncOutbox } from '@/core/db/sync-tables';
import { SessionManager, type SessionTokens, type TokenStore } from '@/core/network/session';
import { SyncEngine } from '@/core/network/sync-engine';
import { medicationSyncEntities } from '@/features/medications/data/sync-entities';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakeServer, json, type Call } from '../../../../test/fakes/fake-server';
import { clinicalDefaults } from '../domain/clinical-data';
import { validateReading, type ValidReading } from '../domain/reading-input';
import { emptyTargetsDraft, validateTargets, type ValidTargets } from '../domain/target-input';
import { ReadingsRepository, TargetsRepository } from './readings-repository';
import { readingSyncEntities } from './sync-entities';
import { bpReadings, bpTargets } from './tables';

const tokens: SessionTokens = {
  patientId: 'patient-1',
  accessToken: 'access-1',
  accessExpiresAt: '2026-11-28T10:15:00Z',
  refreshToken: 'refresh-1',
  refreshExpiresAt: '2026-12-28T10:00:00Z',
};

class MemoryStore implements TokenStore {
  load = async () => tokens;
  save = async () => undefined;
  clear = async () => undefined;
}

const clock = new Date('2026-11-28T08:00:00Z');
let ids = 0;
const engines: SyncEngine[] = [];

async function setup(handle: (call: Call) => Response | Promise<Response>) {
  const db: Db = await createMigratedDb();
  const { api, calls } = fakeServer(handle);
  const session = new SessionManager(api, new MemoryStore());
  await session.load();
  const engine = new SyncEngine(db, session, [...medicationSyncEntities, ...readingSyncEntities], {
    now: () => clock,
    afterPull: () => undefined,
  });
  engines.push(engine);
  const newId = () => `0193a1b2-0000-7000-8000-${String(++ids).padStart(12, '0')}`;
  return {
    db,
    engine,
    calls,
    readings: new ReadingsRepository(
      db,
      newId,
      () => clock,
      () => 'Africa/Cairo',
    ),
    targets: new TargetsRepository(db, newId, () => clock),
    audit: new AuditLog(db, newId, () => clock),
  };
}

function reading(systolic: string, diastolic: string, pulse = ''): ValidReading {
  const result = validateReading(
    {
      systolic,
      diastolic,
      pulse,
      measuredAt: new Date('2026-11-28T07:55:00Z'),
      arm: 'left',
      position: 'sitting',
      note: '',
    },
    clinicalDefaults,
    clock,
  );
  if (!result.ok) throw new Error('invalid reading');
  return result.value;
}

function limits(systolicUpper: string, diastolicUpper: string): ValidTargets {
  const result = validateTargets(
    { ...emptyTargetsDraft, systolicUpper, diastolicUpper },
    clinicalDefaults,
  );
  if (!result.ok) throw new Error('invalid targets');
  return result.value;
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

test('a reading pushes with its units, time zone and base version 0', async () => {
  const { db, engine, calls, readings } = await setup(acceptAll);
  const id = readings.record(reading('128', '82', '70'), { severe: false });

  await engine.run();

  expect(pushes(calls)).toEqual([
    {
      entity: 'bp_reading',
      base_version: 0,
      row: {
        id,
        systolic_mmhg: 128,
        diastolic_mmhg: 82,
        pulse_bpm: 70,
        measured_at: '2026-11-28T07:55:00.000Z',
        time_zone: 'Africa/Cairo',
        arm: 'left',
        position: 'sitting',
        source: 'manual',
        note: null,
        created_at: '2026-11-28T08:00:00.000Z',
        updated_at: '2026-11-28T08:00:00.000Z',
        deleted_at: null,
        version: 0,
      },
    },
  ]);
  expect(db.select().from(bpReadings).get()?.version).toBe(1);
  expect(db.select().from(syncOutbox).all()).toEqual([]);
});

test('a reading in the severe range is saved with its alert_raised audit row, which holds no values', async () => {
  const { db, engine, calls, readings } = await setup(acceptAll);
  const id = readings.record(reading('190', '100'), { severe: true });

  expect(db.select().from(auditEvents).all()).toEqual([
    expect.objectContaining({ kind: 'alert_raised', refId: id, actor: 'patient' }),
  ]);
  await engine.run();

  const audit = pushes(calls).find((c) => c.entity === 'audit_event');
  expect(audit.row).toEqual({
    id: expect.any(String),
    kind: 'alert_raised',
    ref_id: id,
    actor: 'patient',
    occurred_at: '2026-11-28T08:00:00.000Z',
    created_at: '2026-11-28T08:00:00.000Z',
    version: 0,
  });
});

test('setting targets twice updates one row from its version, and clearing sends a tombstone', async () => {
  const { db, engine, calls, targets } = await setup(acceptAll);
  targets.set(limits('130', '80'));
  await engine.run();
  targets.set(limits('135', '85'));
  await engine.run();
  targets.clear();
  await engine.run();

  const targetChanges = pushes(calls).filter((c) => c.entity === 'bp_target');
  expect(
    targetChanges.map((c) => [c.base_version, c.row.systolic_upper_mmhg, c.row.deleted_at]),
  ).toEqual([
    [0, 130, null],
    [1, 135, null],
    [2, 135, '2026-11-28T08:00:00.000Z'],
  ]);
  expect(new Set(targetChanges.map((c) => c.row.id)).size).toBe(1);
  expect(targetChanges.every((c) => c.row.set_by === 'patient')).toBe(true);
  expect(
    pushes(calls)
      .filter((c) => c.entity === 'audit_event')
      .map((c) => c.row.kind),
  ).toEqual(['target_changed', 'target_changed', 'target_changed']);
  expect(targets.currentQuery().get()).toBeUndefined();
  expect(db.select().from(bpTargets).get()?.deletedAt).toEqual(clock);
});

test('pulled doctor-set targets win over the patient’s own and are never cleared by the patient', async () => {
  const doctorRow = {
    id: '0193a1b2-0000-7000-8000-0000000000d1',
    systolic_upper_mmhg: 135,
    systolic_lower_mmhg: null,
    diastolic_upper_mmhg: 85,
    diastolic_lower_mmhg: null,
    pulse_lower_bpm: 50,
    pulse_upper_bpm: 100,
    set_by: 'doctor',
    effective_from: '2026-11-01T08:00:00.000Z',
    created_at: '2026-11-01T08:00:00.000Z',
    updated_at: '2026-11-01T08:00:00.000Z',
    deleted_at: null,
    version: 1,
  };
  const { engine, targets } = await setup((call) =>
    call.path === '/v1/sync/push'
      ? acceptAll(call)
      : json(200, {
          changes: [{ entity: 'bp_target', row: doctorRow }],
          next_cursor: 9,
          has_more: false,
        }),
  );
  targets.set(limits('130', '80'));
  await engine.run();

  expect(targets.currentQuery().get()).toEqual(
    expect.objectContaining({ id: doctorRow.id, setBy: 'doctor', pulseLowerBpm: 50 }),
  );
  targets.clear();
  expect(targets.currentQuery().get()).toEqual(expect.objectContaining({ id: doctorRow.id }));
});

test('pulled readings and audit rows are stored, and a deleted reading leaves the list', async () => {
  const row = {
    id: '0193a1b2-0000-7000-8000-0000000000a1',
    systolic_mmhg: 142,
    diastolic_mmhg: 91,
    pulse_bpm: null,
    measured_at: '2026-11-27T06:30:00.123456Z',
    time_zone: 'Asia/Riyadh',
    arm: null,
    position: null,
    source: 'bluetooth',
    note: 'بعد الراحة',
    created_at: '2026-11-27T06:31:00Z',
    updated_at: '2026-11-27T06:31:00Z',
    deleted_at: null,
    version: 1,
  };
  let page = 0;
  const { db, engine, readings } = await setup((call) => {
    if (call.path === '/v1/sync/push') return acceptAll(call);
    page += 1;
    return json(200, {
      changes:
        page === 1
          ? [
              { entity: 'bp_reading', row },
              {
                entity: 'audit_event',
                row: {
                  id: '0193a1b2-0000-7000-8000-0000000000a2',
                  kind: 'call_launched',
                  ref_id: row.id,
                  actor: 'patient',
                  occurred_at: '2026-11-27T06:32:00Z',
                  created_at: '2026-11-27T06:32:00Z',
                  version: 1,
                },
              },
            ]
          : [
              {
                entity: 'bp_reading',
                row: { ...row, deleted_at: '2026-11-28T07:00:00Z', version: 2 },
              },
            ],
      next_cursor: page,
      has_more: false,
    });
  });

  await engine.run();
  expect(readings.listQuery().all()).toEqual([
    expect.objectContaining({
      id: row.id,
      systolicMmhg: 142,
      source: 'bluetooth',
      note: 'بعد الراحة',
    }),
  ]);
  expect(db.select().from(auditEvents).all()).toEqual([
    expect.objectContaining({ kind: 'call_launched', refId: row.id }),
  ]);

  await engine.run();
  expect(readings.listQuery().all()).toEqual([]);
});

test('a conflict replaces the local reading with the server copy', async () => {
  const { engine, readings } = await setup((call) => {
    if (call.path !== '/v1/sync/push') return emptyPull();
    const change = call.body.changes[0];
    return json(200, {
      results: [
        {
          entity: change.entity,
          id: change.row.id,
          status: 'conflict',
          row: { ...change.row, note: 'edited on another device', version: 3 },
        },
      ],
    });
  });
  const id = readings.record(reading('128', '82'), { severe: false });

  await engine.run();

  expect(readings.get(id)).toEqual(
    expect.objectContaining({ note: 'edited on another device', version: 3 }),
  );
});

test('a call or emergency recorded on its own is an audit row in the outbox', async () => {
  const { db, audit } = await setup(acceptAll);
  audit.record('call_launched', null);

  expect(db.select().from(auditEvents).get()).toEqual(
    expect.objectContaining({ kind: 'call_launched', refId: null }),
  );
  expect(db.select().from(syncOutbox).all()).toEqual([
    expect.objectContaining({ entity: 'audit_event', baseVersion: 0 }),
  ]);
});
