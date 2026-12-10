import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Columns } from '@/core/ui/columns';
import { PageHeader } from '@/core/ui/page-header';
import { PrimaryButton } from '@/core/ui/primary-button';
import { QuickActionGrid, QuickActionTile } from '@/core/ui/quick-action-tile';
import { Screen } from '@/core/ui/screen';
import { SetupPrompts } from '@/features/emergency/ui/setup-prompts';
import { InsightsCard } from '@/features/insights/ui/insights-card';
import { LatestReading } from '@/features/readings/ui/latest-reading';

import { ReminderNotices } from './reminder-notices';
import { SyncStatus } from './sync-status';
import { TodayDoses } from './today-doses';

export function TodayScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <Screen testID="today-screen" size="full">
      <PageHeader title={t('home.title')}>
        <SyncStatus />
      </PageHeader>
      <ReminderNotices />
      <Columns spans={[6, 6]}>
        <LatestReading />
        <TodayDoses addButton />
      </Columns>
      <PrimaryButton
        label={t('home.record')}
        icon="add"
        onPress={() => router.push('/reading/new')}
        testID="today-add-reading"
      />
      <InsightsCard />
      <Text accessibilityRole="header" style={styles.heading}>
        {t('home.quickTitle')}
      </Text>
      <QuickActionGrid>
        <QuickActionTile
          label={t('home.tiles.hospitals')}
          icon="medical-outline"
          onPress={() => router.push('/hospitals')}
          testID="tile-hospitals"
        />
        <QuickActionTile
          label={t('home.tiles.breathing')}
          icon="leaf-outline"
          onPress={() => router.push('/breathing')}
          testID="open-breathing"
        />
        <QuickActionTile
          label={t('home.tiles.report')}
          icon="document-text-outline"
          onPress={() => router.push('/report')}
          testID="tile-report"
        />
        <QuickActionTile
          label={t('home.tiles.assistant')}
          icon="chatbubbles-outline"
          onPress={() => router.push('/assistant')}
          testID="tile-assistant"
        />
        <QuickActionTile
          label={t('home.tiles.symptoms')}
          icon="heart-outline"
          onPress={() => router.push('/symptoms')}
          testID="open-symptoms"
        />
      </QuickActionGrid>
      <SetupPrompts />
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
  });
