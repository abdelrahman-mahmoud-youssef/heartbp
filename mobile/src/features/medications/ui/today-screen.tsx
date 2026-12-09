import { useTranslation } from 'react-i18next';

import { Columns } from '@/core/ui/columns';
import { PageHeader } from '@/core/ui/page-header';
import { Screen } from '@/core/ui/screen';
import { BreathingCard } from '@/features/breathing/ui/breathing-card';
import { SetupPrompts } from '@/features/emergency/ui/setup-prompts';
import { ReadingsTrend } from '@/features/history/ui/readings-trend';
import { InsightsCard } from '@/features/insights/ui/insights-card';
import { LatestReading } from '@/features/readings/ui/latest-reading';
import { TargetSummary } from '@/features/readings/ui/target-summary';

import { ReminderNotices } from './reminder-notices';
import { SyncStatus } from './sync-status';
import { TodayDoses } from './today-doses';

export function TodayScreen() {
  const { t } = useTranslation();
  return (
    <Screen testID="today-screen" size="full">
      <PageHeader title={t('today.title')} settings>
        <SyncStatus />
      </PageHeader>
      <ReminderNotices />
      <Columns spans={[7, 5]}>
        <LatestReading />
        <TargetSummary />
      </Columns>
      <Columns spans={[7, 5]} from="wide">
        <ReadingsTrend />
        <TodayDoses />
      </Columns>
      <InsightsCard />
      <BreathingCard />
      <SetupPrompts />
    </Screen>
  );
}
