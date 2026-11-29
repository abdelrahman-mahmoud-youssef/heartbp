import { reloadAppAsync } from 'expo';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import Storage from 'expo-sqlite/kv-store';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { I18nManager } from 'react-native';

import { applyLayoutDirection } from '@/core/i18n/direction';
import i18n, { currentLanguage } from '@/core/i18n/i18n';
import { AppProviders, useSession } from '@/core/providers';
import { ThemeProvider } from '@/core/theme/theme-provider';
import { useStackScreenOptions } from '@/core/ui/stack-options';
import { StatusMessage } from '@/core/ui/status-message';
import { useEmergencyCall } from '@/features/emergency/ui/use-emergency-call';

export default function RootLayout() {
  const [direction] = useState(() =>
    applyLayoutDirection(currentLanguage(), {
      i18nManager: I18nManager,
      storage: Storage,
      reload: reloadAppAsync,
    }),
  );

  if (direction === 'reloading') {
    return null;
  }
  return (
    <AppProviders>
      <StatusBar style="dark" />
      <RootStack />
    </AppProviders>
  );
}

function RootStack() {
  const screenOptions = useStackScreenOptions();
  const { status } = useSession();
  return (
    <Stack screenOptions={screenOptions}>
      <Stack.Protected guard={status === 'signedOut'}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={status !== 'signedOut'}>
        <Stack.Screen name="(main)" />
      </Stack.Protected>
      {/* Outside every guard: the emergency route is never blocked (heartbp-clinical-safety §4). */}
      <Stack.Screen name="emergency" />
    </Stack>
  );
}

// The router itself may be what failed, so the emergency button dials instead of navigating.
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const { call } = useEmergencyCall();
  return (
    <ThemeProvider language={currentLanguage()}>
      <StatusMessage
        title={i18n.t('errors.generic')}
        hint={i18n.t('errors.genericHint')}
        actionLabel={i18n.t('common.retry')}
        onAction={() => void retry()}
        emergencyAction={call}
      />
    </ThemeProvider>
  );
}
