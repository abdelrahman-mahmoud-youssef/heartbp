import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useTokens } from '@/core/theme/theme-provider';
import { useOpenDoseFromReminder } from '@/features/medications/ui/use-open-dose-from-reminder';

// JavaScript tabs, not NativeTabs: native tab bars render Liquid Glass, a banned look.
export default function TabsLayout() {
  const { t } = useTranslation();
  const tokens = useTokens();
  useOpenDoseFromReminder();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarIcon: () => null,
        tabBarIconStyle: { display: 'none' },
        tabBarActiveTintColor: tokens.color.primary,
        tabBarInactiveTintColor: tokens.color.inkMuted,
        tabBarLabelStyle: { ...tokens.type.label },
        tabBarStyle: {
          minHeight: tokens.primaryButtonHeight,
          backgroundColor: tokens.color.surface,
          borderTopColor: tokens.color.outline,
        },
        tabBarItemStyle: { minHeight: tokens.touchTarget, justifyContent: 'center' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('tabs.today') }} />
      <Tabs.Screen name="medications" options={{ title: t('tabs.medications') }} />
      <Tabs.Screen name="history" options={{ title: t('tabs.history') }} />
      <Tabs.Screen name="account" options={{ title: t('tabs.account') }} />
    </Tabs>
  );
}
