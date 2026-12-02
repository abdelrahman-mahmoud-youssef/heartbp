import * as SecureStore from 'expo-secure-store';

import { deleteAppDatabase } from '@/core/db/open-database';

const PHONE_SIGN_IN_KEY = 'heartbp.session';

// Installs from the phone sign-in era hold another account's copy, which this device can no longer sync.
// The key goes last, so an interrupted cleanup runs again on the next open.
export async function retirePhoneSignIn(resetOnboarding: () => void): Promise<void> {
  if ((await SecureStore.getItemAsync(PHONE_SIGN_IN_KEY)) == null) return;
  await deleteAppDatabase();
  resetOnboarding();
  await SecureStore.deleteItemAsync(PHONE_SIGN_IN_KEY);
}
