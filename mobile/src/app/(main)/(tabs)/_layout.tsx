import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';

import { useInSideNav } from '@/core/ui/layout';
import { destinations } from '@/core/ui/destinations';
import { BottomNav } from '@/core/ui/bottom-nav';
import { useOpenDoseFromReminder } from '@/features/medications/ui/use-open-dose-from-reminder';

const routeNames = {
  today: 'index',
  readings: 'readings',
  medications: 'medications',
  history: 'history',
  hospitals: 'hospitals',
  settings: 'settings',
} as const;

// JavaScript tabs, not NativeTabs: native tab bars render Liquid Glass, a banned look. On the web
// the shell draws the navigation on every page, so the tabs draw none.
export default function TabsLayout() {
  const { t } = useTranslation();
  const inSideNav = useInSideNav();
  useOpenDoseFromReminder();

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={() => (inSideNav || Platform.OS === 'web' ? null : <BottomNav />)}
    >
      {destinations.map(({ key }) => (
        <Tabs.Screen key={key} name={routeNames[key]} options={{ title: t(`tabs.${key}`) }} />
      ))}
    </Tabs>
  );
}
