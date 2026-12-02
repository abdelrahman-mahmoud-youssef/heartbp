import { useCallback } from 'react';

import { useDevice, useServices } from '@/core/providers';

import { deleteServerAccount } from '../data/account-api';

// A phone that never reached the server has nothing there to delete, so it needs no network.
export function useDeleteData(): () => Promise<void> {
  const { session } = useServices();
  const { resetDevice } = useDevice();
  return useCallback(async () => {
    if (await session.hasAccount()) await deleteServerAccount(session);
    await resetDevice();
  }, [session, resetDevice]);
}
