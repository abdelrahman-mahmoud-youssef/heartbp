import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { Platform } from 'react-native';
import { useTranslation } from 'react-i18next';

import { DataServicesProvider } from '@/core/data-services';
import { MigrationGate } from '@/core/db/migration-gate';
import { useOnboarding } from '@/core/onboarding';
import { AssistantShortcutContext } from '@/core/ui/assistant-shortcut';
import { SideNavShell } from '@/core/ui/side-nav';
import { StatusMessage } from '@/core/ui/status-message';
import { useStackScreenOptions } from '@/core/ui/stack-options';

export default function MainLayout() {
  const screenOptions = useStackScreenOptions();
  const { done } = useOnboarding();
  return (
    <MigrationGate>
      <DataServicesProvider>
        <AssistantShortcutContext.Provider value={done}>
          <SideNavShell enabled={done && Platform.OS !== 'web'}>
            <Stack screenOptions={screenOptions}>
              <Stack.Protected guard={!done}>
                <Stack.Screen name="onboarding" />
              </Stack.Protected>
              <Stack.Protected guard={done}>
                <Stack.Screen name="(tabs)" />
              </Stack.Protected>
            </Stack>
          </SideNavShell>
        </AssistantShortcutContext.Provider>
      </DataServicesProvider>
    </MigrationGate>
  );
}

// Errors in this group stop here, so the root Stack (and the emergency route) keeps rendering.
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const { t } = useTranslation();
  return (
    <StatusMessage
      title={t('errors.generic')}
      hint={t('errors.genericHint')}
      actionLabel={t('common.retry')}
      onAction={() => void retry()}
    />
  );
}
