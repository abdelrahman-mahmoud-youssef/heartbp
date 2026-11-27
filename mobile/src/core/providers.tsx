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
import { deleteAppDatabase, openAppDatabase, type AppDatabase } from '@/core/db/open-database';
import { currentLanguage } from '@/core/i18n/i18n';
import { toLanguage } from '@/core/i18n/language';
import { ApiClient } from '@/core/network/api-client';
import { connectQueryManagers, createQueryClient } from '@/core/network/query-client';
import { SecureTokenStore, SessionManager, type SessionTokens } from '@/core/network/session';
import { ThemeProvider } from '@/core/theme/theme-provider';

type DatabaseState =
  | { status: 'opening' }
  | { status: 'ready'; db: AppDatabase }
  | { status: 'failed'; error: unknown };

export type Services = {
  apiClient: ApiClient;
  session: SessionManager;
  database: DatabaseState;
  retryDatabase: () => void;
};

export type SessionStatus = 'loading' | 'signedOut' | 'signedIn';

export type SessionControl = {
  status: SessionStatus;
  signIn: (tokens: SessionTokens) => Promise<void>;
  endSession: () => Promise<void>;
};

const ServicesContext = createContext<Services | null>(null);
const SessionContext = createContext<SessionControl | null>(null);

export function useSession(): SessionControl {
  const session = useContext(SessionContext);
  if (session == null) {
    throw new Error('useSession must be used inside AppProviders');
  }
  return session;
}

export function SessionProvider({
  value,
  children,
}: {
  value: SessionControl;
  children: ReactNode;
}) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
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
  const [session] = useState(() => new SessionManager(apiClient, new SecureTokenStore()));
  const database = useAppDatabase();
  const sessionControl = useSessionControl(session, database.reset);

  useEffect(connectQueryManagers, []);

  const services = useMemo(
    () => ({ apiClient, session, database: database.state, retryDatabase: database.retry }),
    [apiClient, session, database.state, database.retry],
  );

  return (
    <ServicesProvider value={services}>
      <SessionProvider value={sessionControl}>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider language={toLanguage(i18n.language)}>{children}</ThemeProvider>
        </QueryClientProvider>
      </SessionProvider>
    </ServicesProvider>
  );
}

// Ending a session for any reason leaves nothing of the patient on the device.
function useSessionControl(session: SessionManager, resetDatabase: () => Promise<void>) {
  const [status, setStatus] = useState<SessionStatus>('loading');

  const endSession = useCallback(async () => {
    await session.end();
    await resetDatabase();
    setStatus('signedOut');
  }, [session, resetDatabase]);

  useEffect(() => {
    session.onExpired(() => void endSession());
    void session.load().then(
      (signedIn) => setStatus(signedIn ? 'signedIn' : 'signedOut'),
      () => setStatus('signedOut'),
    );
  }, [session, endSession]);

  const signIn = useCallback(
    async (tokens: SessionTokens) => {
      await session.begin(tokens);
      setStatus('signedIn');
    },
    [session],
  );

  return useMemo(() => ({ status, signIn, endSession }), [status, signIn, endSession]);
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

  const reset = useCallback(async () => {
    if (state.status === 'ready') state.db.$client.closeSync();
    setState({ status: 'opening' });
    await deleteAppDatabase();
    setAttempt((n) => n + 1);
  }, [state]);

  return { state, retry, reset };
}
