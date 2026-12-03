import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useInSideNav } from '@/core/ui/layout';
import { destinations } from '@/core/ui/side-nav';
import { TabBar } from '@/core/ui/tab-bar';
import { useOpenDoseFromReminder } from '@/features/medications/ui/use-open-dose-from-reminder';

const routeNames = {
  today: 'index',
  readings: 'readings',
  medications: 'medications',
  history: 'history',
  hospitals: 'hospitals',
  settings: 'settings',
} as const;

// JavaScript tabs, not NativeTabs: native tab bars render Liquid Glass, a banned look.
export default function TabsLayout() {
  const { t } = useTranslation();
  const inSideNav = useInSideNav();
  useOpenDoseFromReminder();

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => (inSideNav ? null : <TabBar {...props} />)}
    >
      {destinations.map(({ key }) => (
        <Tabs.Screen key={key} name={routeNames[key]} options={{ title: t(`tabs.${key}`) }} />
      ))}
    </Tabs>
  );
}
