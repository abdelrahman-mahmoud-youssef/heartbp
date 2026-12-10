import { addNetworkStateListener } from 'expo-network';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { AuditLog } from '@/core/audit/audit-log';
import { startReminderRefresh } from '@/core/background/reminder-refresh-task';
import type { Db } from '@/core/db/db';
import { newId } from '@/core/db/ids';
import { SyncEngine } from '@/core/network/sync-engine';
import { ConversationRepository } from '@/features/assistant/data/conversation-repository';
import { ContactsRepository } from '@/features/emergency/data/contacts-repository';
import { emergencySyncEntities } from '@/features/emergency/data/sync-entities';
import { useServices } from '@/core/providers';
import { DoseEventsRepository } from '@/features/medications/data/dose-events-repository';
import { MedicationsRepository } from '@/features/medications/data/medications-repository';
import { liveScheduler } from '@/features/medications/data/live-scheduler';
import type { ReminderNotifications } from '@/features/medications/data/reminder-notifications';
import { ReminderScheduler } from '@/features/medications/data/reminder-scheduler';
import { medicationSyncEntities } from '@/features/medications/data/sync-entities';
import {
  ReadingsRepository,
  TargetsRepository,
} from '@/features/readings/data/readings-repository';
import { readingSyncEntities } from '@/features/readings/data/sync-entities';
import {
  MAX_PENDING_REMINDERS_ANDROID,
  MAX_PENDING_REMINDERS_IOS,
} from '@/features/medications/domain/reminder-window';

export type DataServices = {
  medications: MedicationsRepository;
  doses: DoseEventsRepository;
  readings: ReadingsRepository;
  targets: TargetsRepository;
  audit: AuditLog;
  contacts: ContactsRepository;
  conversation: ConversationRepository;
  scheduler: ReminderScheduler;
  syncEngine: SyncEngine;
  notifications: ReminderNotifications;
};

const DataContext = createContext<DataServices | null>(null);

export function useData(): DataServices {
  const data = useContext(DataContext);
  if (data == null) {
    throw new Error('useData must be used inside DataServicesProvider');
  }
  return data;
}

export function DataProvider({ value, children }: { value: DataServices; children: ReactNode }) {
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function createDataServices(
  db: Db,
  session: ConstructorParameters<typeof SyncEngine>[1],
  notifications: ReminderNotifications,
  now: () => Date = () => new Date(),
): DataServices {
  const medications = new MedicationsRepository(db, newId, now);
  const doses = new DoseEventsRepository(db, newId, now);
  const maxPending =
    Platform.OS === 'ios' ? MAX_PENDING_REMINDERS_IOS : MAX_PENDING_REMINDERS_ANDROID;
  const scheduler = new ReminderScheduler(medications, doses, notifications, now, maxPending);
  const readings = new ReadingsRepository(db, newId, now);
  const targets = new TargetsRepository(db, newId, now);
  const audit = new AuditLog(db, newId, now);
  const contacts = new ContactsRepository(db, newId, now);
  const entities = [...medicationSyncEntities, ...readingSyncEntities, ...emergencySyncEntities];
  const syncEngine = new SyncEngine(db, session, entities, {
    now,
    afterPull: () => scheduler.sync(),
  });
  return {
    medications,
    doses,
    readings,
    targets,
    audit,
    contacts,
    conversation: new ConversationRepository(db),
    scheduler,
    syncEngine,
    notifications,
  };
}

// Runs inside the migration gate, so every table exists before the first query.
export function DataServicesProvider({ children }: { children: ReactNode }) {
  const { database, session, notifications } = useServices();
  if (database.status !== 'ready') {
    throw new Error('DataServicesProvider needs an open database');
  }
  const db: Db = database.db;
  const [data] = useState(() => createDataServices(db, session, notifications));

  useEffect(() => {
    void startReminderRefresh().catch(() => undefined);
    const refresh = () => {
      void data.scheduler.sync();
      data.syncEngine.kick();
    };
    refresh();
    const appState = AppState.addEventListener('change', (status) => {
      if (status === 'active') refresh();
    });
    let online = true;
    const network = addNetworkStateListener((state) => {
      const connected = state.isConnected !== false && state.isInternetReachable !== false;
      if (connected && !online) data.syncEngine.kick();
      online = connected;
    });
    return () => {
      appState.remove();
      network.remove();
    };
  }, [data]);

  // The browser keeps the copy in memory only, so leaving with changes not yet pushed would lose them.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const warn = (event: Event) => {
      if (data.syncEngine.getState().pending > 0) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [data]);

  useEffect(() => liveScheduler.attach(data.scheduler), [data]);
  useEffect(() => () => data.syncEngine.dispose(), [data]);

  return <DataProvider value={data}>{children}</DataProvider>;
}
