import { reloadAppAsync } from 'expo';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { I18nManager, Platform } from 'react-native';

import { applyLayoutDirection } from '@/core/i18n/direction';
import i18n, { currentLanguage } from '@/core/i18n/i18n';
import { AppProviders, useDevice } from '@/core/providers';
import { settingsStorage } from '@/core/settings';
import { useAppFonts } from '@/core/theme/app-fonts';
import { ThemeProvider } from '@/core/theme/theme-provider';
import { useWebGlobalStyles } from '@/core/theme/web-styles';
import { SideNavShell } from '@/core/ui/side-nav';
import { useStackScreenOptions } from '@/core/ui/stack-options';
import { StatusMessage } from '@/core/ui/status-message';
import { useEmergencyCall } from '@/features/emergency/ui/use-emergency-call';

export default function RootLayout() {
  const [direction] = useState(() =>
    applyLayoutDirection(currentLanguage(), {
      i18nManager: I18nManager,
      storage: settingsStorage,
      reload: reloadAppAsync,
    }),
  );

  const fontsReady = useAppFonts();
  useWebGlobalStyles();

  if (direction === 'reloading' || !fontsReady) {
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
  const { linked } = useDevice();
  if (linked == null) return null;
  return (
    <SideNavShell enabled={linked && Platform.OS === 'web'}>
      <Stack screenOptions={screenOptions}>
        <Stack.Protected guard={linked} redirectTo="/link">
          <Stack.Screen name="(main)" />
        </Stack.Protected>
        <Stack.Protected guard={!linked} redirectTo="/">
          <Stack.Screen name="link" />
        </Stack.Protected>
        {/* Outside (main), so no gate can block the emergency route (heartbp-clinical-safety §4). */}
        <Stack.Screen name="emergency" />
        <Stack.Screen name="privacy" />
        <Stack.Screen name="connect" />
      </Stack>
    </SideNavShell>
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
