import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { readSetting, settingsStorage, type SettingsStorage } from '@/core/settings';

const KEY = 'heartbp.onboardingDone';

export type OnboardingControl = { done: boolean; complete: () => void; reset: () => void };

const OnboardingContext = createContext<OnboardingControl | null>(null);

export function useOnboarding(): OnboardingControl {
  const onboarding = useContext(OnboardingContext);
  if (onboarding == null) {
    throw new Error('useOnboarding must be used inside AppProviders');
  }
  return onboarding;
}

export function OnboardingProvider({
  value,
  children,
}: {
  value: OnboardingControl;
  children: ReactNode;
}) {
  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

// Kept on the device, and cleared when the data is deleted. A browser skips setup: it joins an account a phone set up.
export function useOnboardingControl(
  storage: SettingsStorage = settingsStorage,
): OnboardingControl {
  const [done, setDone] = useState(
    () => Platform.OS === 'web' || readSetting(storage, KEY) === '1',
  );
  const complete = useCallback(() => {
    storage.setItemSync(KEY, '1');
    setDone(true);
  }, [storage]);
  const reset = useCallback(() => {
    storage.removeItemSync(KEY);
    setDone(Platform.OS === 'web');
  }, [storage]);
  return useMemo(() => ({ done, complete, reset }), [done, complete, reset]);
}
