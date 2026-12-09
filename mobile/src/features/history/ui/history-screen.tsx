import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatDate } from '@/core/i18n/format';
import { isolateLtr } from '@/core/i18n/isolate';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { Columns } from '@/core/ui/columns';
import { PageHeader } from '@/core/ui/page-header';
import { pageOf, Pagination } from '@/core/ui/pagination';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { addDays } from '@/features/medications/domain/local-time';
import { InsightsCard } from '@/features/insights/ui/insights-card';
import { DoseHistoryList, useDosesSince } from '@/features/medications/ui/dose-history-list';
import { useToday } from '@/features/medications/ui/use-medications';
import { useEvaluatedReadings } from '@/features/readings/ui/use-readings';

import { adherence } from '../domain/adherence';
import { dailyAverages, periodAverage } from '../domain/daily-averages';
import { LazyReadingsChart } from './lazy-readings-chart';
import { PeriodPicker } from './period-picker';
import { ChartLegend } from './readings-trend';

const DAYS_PER_PAGE = 7;

const periods = [7, 30] as const;
type Period = (typeof periods)[number];

export function HistoryScreen() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const [period, setPeriod] = useState<Period>(7);
  const { daysPage } = useLocalSearchParams<{ daysPage?: string }>();
  const today = useToday();
  const since = addDays(today, 1 - period);
  const { readings, targets } = useEvaluatedReadings();
  const days = dailyAverages(readings, today, period);
  const average = periodAverage(days);
  const counts = adherence(useDosesSince(since));
  const periodName = t(`history.period${period}`);
  const mmhg = (systolic: number, diastolic: number) =>
    isolateLtr(t('readings.averageValue', { systolic, diastolic }));

  const dayRows = [...days].reverse().filter((day) => day.average != null);
  const shownDays = pageOf(dayRows, Number(daysPage ?? 1), DAYS_PER_PAGE);

  return (
    <Screen testID="history-screen" size="full">
      <PageHeader title={t('history.title')} settings>
        <View style={styles.headerAction}>
          <SecondaryButton
            label={t('report.open')}
            icon="document-text-outline"
            onPress={() => router.push('/report')}
            testID="open-report"
          />
        </View>
      </PageHeader>
      <Columns spans={[7, 5]} from="wide">
        <Card>
          <View style={styles.cardHead}>
            <Text accessibilityRole="header" style={styles.heading}>
              {t('history.readingsTitle')}
            </Text>
            <PeriodPicker options={periods} value={period} onChange={setPeriod} />
          </View>
          {average == null ? (
            <Text style={styles.body}>{t('history.noReadings')}</Text>
          ) : (
            <>
              <View style={styles.averageRow}>
                <Text style={styles.averageText} testID="history-average">
                  {t('history.average', {
                    value: mmhg(average.systolicMmhg, average.diastolicMmhg),
                  })}
                </Text>
                <Text style={styles.muted}>
                  {t('history.readingCount', { count: average.count })}
                </Text>
              </View>
              <LazyReadingsChart
                days={days}
                systolicTarget={targets?.systolicUpperMmhg ?? null}
                label={t('history.chartLabel', { period: periodName })}
              />
              <ChartLegend targetUpper={targets?.systolicUpperMmhg ?? null} />
              <View>
                {shownDays.items.map(({ date, average: day }, index) =>
                  day == null ? null : (
                    <View
                      key={date}
                      accessible
                      accessibilityLabel={t('history.dayLabel', {
                        date: formatDate(date, language),
                        systolic: day.systolicMmhg,
                        diastolic: day.diastolicMmhg,
                        count: day.count,
                      })}
                      style={[styles.dayRow, index > 0 && styles.divided]}
                      testID={`day-${date}`}
                    >
                      <View style={styles.dayText}>
                        <Text style={styles.body}>{formatDate(date, language)}</Text>
                        <Text style={styles.muted}>
                          {t('history.readingCount', { count: day.count })}
                        </Text>
                      </View>
                      <Text style={styles.value}>{mmhg(day.systolicMmhg, day.diastolicMmhg)}</Text>
                    </View>
                  ),
                )}
              </View>
              <Pagination
                page={shownDays.page}
                pages={shownDays.pages}
                onChange={(page) => router.setParams({ daysPage: String(page) })}
                testID="day-pages"
              />
            </>
          )}
        </Card>
        <View style={styles.side}>
          <InsightsCard showEmpty />
          <Card>
            <Text accessibilityRole="header" style={styles.heading}>
              {t('history.dosesTitle')}
            </Text>
            <Text style={styles.body} testID="history-adherence">
              {t('history.adherence', counts)}
            </Text>
            <DoseHistoryList since={since} />
          </Card>
        </View>
      </Columns>
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    headerAction: { alignItems: 'flex-start' },
    side: { gap: tokens.space.lg },
    cardHead: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: tokens.space.sm,
    },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    muted: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    averageRow: { gap: tokens.space.xs },
    averageText: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    dayRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: tokens.space.sm,
      paddingVertical: tokens.space.md,
    },
    divided: { borderTopWidth: 1, borderTopColor: tokens.color.divider },
    dayText: { gap: tokens.space.xs },
    value: { ...tokens.type.button, color: tokens.color.ink, textAlign: 'auto' },
  });
