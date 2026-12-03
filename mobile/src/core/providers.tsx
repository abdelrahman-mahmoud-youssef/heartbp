import { QueryClientProvider } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';

import { stopReminderRefresh } from '@/core/background/reminder-refresh-task';
import { apiBaseUrl } from '@/core/config';
import { deleteAppDatabase, openAppDatabase, type AppDatabase } from '@/core/db/open-database';
import { currentLanguage } from '@/core/i18n/i18n';
import { reminderText } from '@/core/i18n/reminder-text';
import { toLanguage } from '@/core/i18n/language';
import { ApiClient } from '@/core/network/api-client';
import { connectQueryManagers, createQueryClient } from '@/core/network/query-client';
import { SecureAccountStore, SessionManager } from '@/core/network/session';
import { joinAccount } from '@/core/join-account';
import { OnboardingProvider, useOnboardingControl } from '@/core/onboarding';
import { retirePhoneSignIn } from '@/core/retire-phone-sign-in';
import { ThemeProvider } from '@/core/theme/theme-provider';
import { deleteReportFiles } from '@/features/history/data/report-file';
import {
  ReminderNotifications,
  showRemindersWhileOpen,
} from '@/features/medications/data/reminder-notifications';
import { afterReminderRebuilds } from '@/features/medications/data/reminder-scheduler';

type DatabaseState =
  | { status: 'opening' }
  | { status: 'ready'; db: AppDatabase; reset: boolean }
  | { status: 'failed'; error: unknown };

export type Services = {
  apiClient: ApiClient;
  session: SessionManager;
  notifications: ReminderNotifications;
  database: DatabaseState;
  retryDatabase: () => void;
  acknowledgeDatabaseReset: () => void;
};

export type DeviceControl = {
  resetDevice: () => Promise<void>;
  joinAccount: (code: string) => Promise<void>;
};

const ServicesContext = createContext<Services | null>(null);
const DeviceContext = createContext<DeviceControl | null>(null);

export function useDevice(): DeviceControl {
  const device = useContext(DeviceContext);
  if (device == null) {
    throw new Error('useDevice must be used inside AppProviders');
  }
  return device;
}

export function DeviceProvider({ value, children }: { value: DeviceControl; children: ReactNode }) {
  return <DeviceContext.Provider value={value}>{children}</DeviceContext.Provider>;
}

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (services == null) {
    throw new Error('useServices must be used inside AppProviders');
  }
  return services;
}

export function ServicesProvider({ value, children }: { value: Services; children: ReactNode }) {
  return <ServicesContext.Provider value={value}>{children}</ServicesContext.Provider>;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation();
  const [queryClient] = useState(createQueryClient);
  const [apiClient] = useState(() => new ApiClient(apiBaseUrl(), currentLanguage));
  const [session] = useState(() => new SessionManager(apiClient, new SecureAccountStore()));
  const [notifications] = useState(() => new ReminderNotifications(reminderText(i18n)));
  const onboarding = useOnboardingControl();
  const database = useAppDatabase(onboarding.reset);
  const device = useDeviceControl(session, notifications, database.reset, onboarding.reset);

  useEffect(connectQueryManagers, []);
  useEffect(() => void session.load().catch(() => undefined), [session]);
  useEffect(showRemindersWhileOpen, []);

  const services = useMemo(
    () => ({
      apiClient,
      session,
      notifications,
      database: database.state,
      retryDatabase: database.retry,
      acknowledgeDatabaseReset: database.acknowledgeReset,
    }),
    [apiClient, session, notifications, database.state, database.retry, database.acknowledgeReset],
  );

  return (
    <ServicesProvider value={services}>
      <DeviceProvider value={device}>
        <OnboardingProvider value={onboarding}>
          <QueryClientProvider client={queryClient}>
            <ThemeProvider language={toLanguage(i18n.language)}>{children}</ThemeProvider>
          </QueryClientProvider>
        </OnboardingProvider>
      </DeviceProvider>
    </ServicesProvider>
  );
}

// Deleting the data leaves nothing of the patient on the device, and the next open starts a new account.
function useDeviceControl(
  session: SessionManager,
  notifications: ReminderNotifications,
  resetDatabase: (beforeReopen?: () => Promise<void>) => Promise<void>,
  resetOnboarding: () => void,
): DeviceControl {
  const clearDevice = useCallback(async () => {
    await stopReminderRefresh().catch(() => undefined);
    await afterReminderRebuilds(() => notifications.cancelAll()).catch(() => undefined);
    await deleteReportFiles().catch(() => undefined);
  }, [notifications]);

  const resetDevice = useCallback(async () => {
    await session.forget();
    await clearDevice();
    await resetDatabase();
    resetOnboarding();
  }, [session, clearDevice, resetDatabase, resetOnboarding]);

  const join = useCallback(
    (code: string) => joinAccount(code, { session, clearDevice, resetDatabase }),
    [session, clearDevice, resetDatabase],
  );

  return useMemo(() => ({ resetDevice, joinAccount: join }), [resetDevice, join]);
}

function useAppDatabase(resetOnboarding: () => void) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<DatabaseState>({ status: 'opening' });

  useEffect(() => {
    let active = true;
    retirePhoneSignIn(resetOnboarding)
      .then(openAppDatabase)
      .then(
        ({ db, reset }) =>
          active ? setState({ status: 'ready', db, reset }) : db.$client.closeSync(),
        (error: unknown) => active && setState({ status: 'failed', error }),
      );
    return () => {
      active = false;
    };
  }, [attempt, resetOnboarding]);

  const retry = useCallback(() => {
    if (state.status === 'ready') state.db.$client.closeSync();
    setState({ status: 'opening' });
    setAttempt((n) => n + 1);
  }, [state]);

  const reset = useCallback(
    async (beforeReopen?: () => Promise<void>) => {
      if (state.status === 'ready') state.db.$client.closeSync();
      setState({ status: 'opening' });
      await deleteAppDatabase();
      await beforeReopen?.();
      setAttempt((n) => n + 1);
    },
    [state],
  );

  const acknowledgeReset = useCallback(
    () =>
      setState((current) => (current.status === 'ready' ? { ...current, reset: false } : current)),
    [],
  );

  return { state, retry, reset, acknowledgeReset };
}
