import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { Columns } from '@/core/ui/columns';
import { Notice } from '@/core/ui/notice';
import { PageHeader } from '@/core/ui/page-header';
import { pageOf, Pagination } from '@/core/ui/pagination';
import { PrimaryButton } from '@/core/ui/primary-button';
import { useLayout } from '@/core/ui/layout';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { ReadingsHistoryCard } from '@/features/history/ui/readings-history-card';
import { InsightsCard } from '@/features/insights/ui/insights-card';

import { clinicalDefaults } from '../domain/clinical-data';
import { showsTrend } from '../domain/summary';
import { ReadingStatusLine, ReadingValue, readingWhen } from './reading-display';
import { TargetSummary } from './target-summary';
import { useEvaluatedReadings } from './use-readings';

const PAGE_SIZE = 10;

export function ReadingsScreen() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const { medium } = useLayout();
  const { page } = useLocalSearchParams<{ page?: string }>();
  const { readings, targets } = useEvaluatedReadings();
  const trend = showsTrend(readings, new Date(), clinicalDefaults.trend);
  const current = pageOf(readings, Number(page ?? 1), PAGE_SIZE);

  return (
    <Screen testID="readings-screen" size="full">
      <PageHeader title={t('readings.title')} />
      <View style={medium ? styles.actionsRow : styles.actions}>
        <PrimaryButton
          label={t('readings.add')}
          icon="add"
          onPress={() => router.push('/reading/new')}
          testID="add-reading"
        />
        <SecondaryButton
          label={t('report.open')}
          icon="document-text-outline"
          onPress={() => router.push('/report')}
          testID="open-report"
        />
      </View>
      {trend && (
        <Notice
          tone="warning"
          live
          text={
            targets == null ? t('clinical.trend.withoutTargets') : t('clinical.trend.aboveTarget')
          }
          testID="trend-notice"
        />
      )}
      {targets == null && <Notice text={t('clinical.noTargets')} testID="no-targets-notice" />}
      <Columns spans={[7, 4]} from="wide">
        <View style={styles.main}>
          <ReadingsHistoryCard />
          <Card>
            {readings.length === 0 ? (
              <Text style={styles.body}>{t('readings.empty')}</Text>
            ) : (
              <View>
                {current.items.map((reading, index) => (
                  <View
                    key={reading.id}
                    style={[styles.row, index > 0 && styles.divided]}
                    testID={`reading-${reading.id}`}
                  >
                    <Text style={styles.when}>{readingWhen(reading.measuredAt, language)}</Text>
                    <ReadingValue {...reading} size="compact" />
                    <ReadingStatusLine status={reading.status} testID={`status-${reading.id}`} />
                  </View>
                ))}
              </View>
            )}
            <Pagination
              page={current.page}
              pages={current.pages}
              onChange={(next) => router.setParams({ page: String(next) })}
              testID="reading-pages"
            />
          </Card>
        </View>
        <View style={styles.side}>
          <TargetSummary />
          <InsightsCard showEmpty />
        </View>
      </Columns>
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    actions: { gap: tokens.space.sm },
    actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
    main: { gap: tokens.space.lg },
    side: { gap: tokens.space.lg },
    row: { gap: tokens.space.sm, paddingVertical: tokens.space.md },
    divided: { borderTopWidth: 1, borderTopColor: tokens.color.divider },
    when: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
