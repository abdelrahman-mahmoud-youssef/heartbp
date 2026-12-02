import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useTokens } from '@/core/theme/theme-provider';
import { Icon } from '@/core/ui/icon';
import { useOpenDoseFromReminder } from '@/features/medications/ui/use-open-dose-from-reminder';

// JavaScript tabs, not NativeTabs: native tab bars render Liquid Glass, a banned look.
export default function TabsLayout() {
  const { t } = useTranslation();
  const tokens = useTokens();
  useOpenDoseFromReminder();
  const iconColor = (focused: boolean) => (focused ? tokens.color.primary : tokens.color.inkMuted);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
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
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.today'),
          tabBarIcon: ({ focused }) => <Icon name="today-outline" color={iconColor(focused)} />,
        }}
      />
      <Tabs.Screen
        name="readings"
        options={{
          title: t('tabs.readings'),
          tabBarIcon: ({ focused }) => <Icon name="pulse-outline" color={iconColor(focused)} />,
        }}
      />
      <Tabs.Screen
        name="medications"
        options={{
          title: t('tabs.medications'),
          tabBarIcon: ({ focused }) => <Icon name="medkit-outline" color={iconColor(focused)} />,
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: t('tabs.history'),
          tabBarIcon: ({ focused }) => <Icon name="time-outline" color={iconColor(focused)} />,
        }}
      />
      <Tabs.Screen
        name="hospitals"
        options={{
          title: t('tabs.hospitals'),
          tabBarIcon: ({ focused }) => <Icon name="medical-outline" color={iconColor(focused)} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t('tabs.settings'),
          tabBarIcon: ({ focused }) => <Icon name="settings-outline" color={iconColor(focused)} />,
        }}
      />
    </Tabs>
  );
}
