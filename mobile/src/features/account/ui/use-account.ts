import { useCallback, useMemo } from 'react';

import { useData } from '@/core/data-services';
import { useServices, useSession } from '@/core/providers';

import { AccountApi } from '../data/account-api';

export function useAccountApi(): AccountApi {
  const { apiClient, session } = useServices();
  return useMemo(() => new AccountApi(apiClient, session), [apiClient, session]);
}

export function useUnsavedChanges(): () => Promise<number> {
  const { syncEngine } = useData();
  return useCallback(async () => {
    await syncEngine.run();
    const { pending, failed } = syncEngine.getState();
    return pending + failed;
  }, [syncEngine]);
}

// Signing out works offline too: the server call is best-effort, the local wipe is not.
export function useSignOut(): () => Promise<void> {
  const api = useAccountApi();
  const { endSession } = useSession();
  return useCallback(async () => {
    await api.logout().catch(() => undefined);
    await endSession();
  }, [api, endSession]);
}

export function useDeleteAccount(): () => Promise<void> {
  const api = useAccountApi();
  const { endSession } = useSession();
  return useCallback(async () => {
    await api.deleteAccount();
    await endSession();
  }, [api, endSession]);
}
