import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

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

// Kept on the device, and cleared at sign-out: contacts belong to the account, so the next patient sets up their own.
export function useOnboardingControl(
  storage: SettingsStorage = settingsStorage,
): OnboardingControl {
  const [done, setDone] = useState(() => readSetting(storage, KEY) === '1');
  const complete = useCallback(() => {
    storage.setItemSync(KEY, '1');
    setDone(true);
  }, [storage]);
  const reset = useCallback(() => {
    storage.removeItemSync(KEY);
    setDone(false);
  }, [storage]);
  return useMemo(() => ({ done, complete, reset }), [done, complete, reset]);
}
