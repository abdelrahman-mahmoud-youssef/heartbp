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

import { apiBaseUrl } from '@/core/config';
import { openAppDatabase, type AppDatabase } from '@/core/db/open-database';
import { currentLanguage } from '@/core/i18n/i18n';
import { toLanguage } from '@/core/i18n/language';
import { ApiClient } from '@/core/network/api-client';
import { connectQueryManagers, createQueryClient } from '@/core/network/query-client';
import { ThemeProvider } from '@/core/theme/theme-provider';

type DatabaseState =
  | { status: 'opening' }
  | { status: 'ready'; db: AppDatabase }
  | { status: 'failed'; error: unknown };

export type Services = {
  apiClient: ApiClient;
  database: DatabaseState;
  retryDatabase: () => void;
};

const ServicesContext = createContext<Services | null>(null);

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
  const database = useAppDatabase();

  useEffect(connectQueryManagers, []);

  const services = useMemo(
    () => ({ apiClient, database: database.state, retryDatabase: database.retry }),
    [apiClient, database.state, database.retry],
  );

  return (
    <ServicesProvider value={services}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider language={toLanguage(i18n.language)}>{children}</ThemeProvider>
      </QueryClientProvider>
    </ServicesProvider>
  );
}

function useAppDatabase() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<DatabaseState>({ status: 'opening' });

  useEffect(() => {
    let active = true;
    openAppDatabase().then(
      (db) => (active ? setState({ status: 'ready', db }) : db.$client.closeSync()),
      (error: unknown) => active && setState({ status: 'failed', error }),
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    if (state.status === 'ready') state.db.$client.closeSync();
    setState({ status: 'opening' });
    setAttempt((n) => n + 1);
  }, [state]);

  return { state, retry };
}
