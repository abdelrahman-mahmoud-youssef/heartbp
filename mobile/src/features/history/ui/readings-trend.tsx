import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { isolateLtr } from '@/core/i18n/isolate';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { useToday } from '@/features/medications/ui/use-medications';
import { useEvaluatedReadings } from '@/features/readings/ui/use-readings';

import { dailyAverages } from '../domain/daily-averages';
import { LazyReadingsChart } from './lazy-readings-chart';
import { PeriodPicker } from './period-picker';

const periods = [7, 30] as const;
type Period = (typeof periods)[number];

export function ReadingsTrend() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const [period, setPeriod] = useState<Period>(30);
  const today = useToday();
  const { readings, targets } = useEvaluatedReadings();
  const days = dailyAverages(readings, today, period);
  const empty = days.every((day) => day.average == null);
  return (
    <Card style={styles.card} testID="readings-trend">
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.heading}>
          {t(`history.period${period}`)}
        </Text>
        <PeriodPicker options={periods} value={period} onChange={setPeriod} />
      </View>
      {empty ? (
        <Text style={styles.muted}>{t('history.noReadings')}</Text>
      ) : (
        <>
          <LazyReadingsChart
            days={days}
            systolicTarget={targets?.systolicUpperMmhg ?? null}
            label={t('history.chartLabel', { period: t(`history.period${period}`) })}
          />
          <ChartLegend targetUpper={targets?.systolicUpperMmhg ?? null} />
        </>
      )}
    </Card>
  );
}

export function ChartLegend({ targetUpper }: { targetUpper: number | null }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.legend}>
      <View style={styles.legendRow}>
        <View style={styles.keyBar} />
        <Text style={styles.muted}>{t('history.chartLegend')}</Text>
      </View>
      {targetUpper != null && (
        <View style={styles.legendRow}>
          <View style={styles.keyTarget} />
          <Text style={styles.muted}>
            {t('history.targetLegend', { value: isolateLtr(String(targetUpper)) })}
          </Text>
        </View>
      )}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    card: { flexGrow: 1 },
    head: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: tokens.space.sm,
    },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    muted: { ...tokens.type.label, color: tokens.color.inkMuted, flexShrink: 1, textAlign: 'auto' },
    legend: { gap: tokens.space.sm },
    legendRow: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
    keyBar: {
      width: tokens.space.sm + tokens.space.xs,
      height: tokens.space.lg,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.chartBar,
    },
    keyTarget: {
      width: tokens.space.lg,
      borderTopWidth: 2,
      borderStyle: 'dashed',
      borderColor: tokens.color.accentInk,
    },
  });
