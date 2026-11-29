import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDate } from '@/core/i18n/format';
import { isolateLtr } from '@/core/i18n/isolate';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Screen } from '@/core/ui/screen';
import { addDays } from '@/features/medications/domain/local-time';
import { DoseHistoryList, useDosesSince } from '@/features/medications/ui/dose-history-list';
import { useToday } from '@/features/medications/ui/use-medications';
import { useEvaluatedReadings } from '@/features/readings/ui/use-readings';

import { adherence } from '../domain/adherence';
import { dailyAverages, periodAverage } from '../domain/daily-averages';
import { ReadingsChart } from './readings-chart';

const periods = [7, 30] as const;
type Period = (typeof periods)[number];

export function HistoryScreen() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const [period, setPeriod] = useState<Period>(7);
  const today = useToday();
  const since = addDays(today, 1 - period);
  const { readings, targets } = useEvaluatedReadings();
  const days = dailyAverages(readings, today, period);
  const average = periodAverage(days);
  const counts = adherence(useDosesSince(since));
  const periodName = t(`history.period${period}`);
  const mmhg = (systolic: number, diastolic: number) =>
    isolateLtr(t('readings.averageValue', { systolic, diastolic }));

  return (
    <Screen testID="history-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('history.title')}
      </Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t('history.period')}
        style={styles.options}
      >
        {periods.map((option) => {
          const selected = option === period;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => setPeriod(option)}
              testID={`period-${option}`}
              style={({ pressed }) => [
                styles.option,
                selected && styles.optionSelected,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                {t(`history.period${option}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text accessibilityRole="header" style={styles.heading}>
        {t('history.readingsTitle')}
      </Text>
      {average == null ? (
        <Text style={styles.body}>{t('history.noReadings')}</Text>
      ) : (
        <>
          <Text style={styles.body} testID="history-average">
            {t('history.average', { value: mmhg(average.systolicMmhg, average.diastolicMmhg) })}
          </Text>
          <Text style={styles.muted}>{t('history.readingCount', { count: average.count })}</Text>
          <ReadingsChart
            days={days}
            systolicTarget={targets?.systolicUpperMmhg ?? null}
            label={t('history.chartLabel', { period: periodName })}
          />
          <Text style={styles.muted}>{t('history.chartLegend')}</Text>
          {targets != null && (
            <Text style={styles.muted}>
              {t('history.targetLegend', {
                value: isolateLtr(String(targets.systolicUpperMmhg)),
              })}
            </Text>
          )}
          <View style={styles.days}>
            {[...days].reverse().map(({ date, average: day }) =>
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
                  style={styles.dayRow}
                  testID={`day-${date}`}
                >
                  <Text style={styles.body}>{formatDate(date, language)}</Text>
                  <Text style={styles.value}>{mmhg(day.systolicMmhg, day.diastolicMmhg)}</Text>
                  <Text style={styles.muted}>
                    {t('history.readingCount', { count: day.count })}
                  </Text>
                </View>
              ),
            )}
          </View>
        </>
      )}

      <Text accessibilityRole="header" style={styles.heading}>
        {t('history.dosesTitle')}
      </Text>
      <Text style={styles.body} testID="history-adherence">
        {t('history.adherence', counts)}
      </Text>
      <DoseHistoryList since={since} />
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    muted: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    value: {
      ...tokens.type.bodyLarge,
      color: tokens.color.ink,
      fontVariant: ['tabular-nums'],
      textAlign: 'auto',
    },
    options: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
    option: {
      minHeight: tokens.touchTarget,
      minWidth: tokens.touchTarget,
      justifyContent: 'center',
      paddingHorizontal: tokens.space.md,
      borderWidth: 2,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
    },
    optionSelected: { borderColor: tokens.color.primary, backgroundColor: tokens.color.primary },
    optionText: { ...tokens.type.label, color: tokens.color.ink },
    optionTextSelected: { color: tokens.color.onPrimary },
    pressed: { opacity: tokens.pressedOpacity },
    days: { gap: tokens.space.sm },
    dayRow: {
      gap: tokens.space.xs,
      paddingVertical: tokens.space.sm,
      borderBottomWidth: 1,
      borderColor: tokens.color.outline,
    },
  });
