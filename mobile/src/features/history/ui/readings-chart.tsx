import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatDayMonth, formatWeekdayShort } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { ltrLayout } from '@/core/i18n/isolate';

import { chartScale, fraction } from '../domain/chart-scale';
import type { Day } from '../domain/daily-averages';

// Drawn with plain views: one bar per day from the average diastolic to the average systolic.
// Readings run left to right in every language (heartbp-ui-design), so the chart is an LTR view.
export function ReadingsChart({
  days,
  systolicTarget,
  label,
}: {
  days: readonly Day[];
  systolicTarget: number | null;
  label: string;
}) {
  const { i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const tokens = useTokens();
  const values = days.flatMap((d) =>
    d.average == null ? [] : [d.average.systolicMmhg, d.average.diastolicMmhg],
  );
  if (values.length === 0) return null;
  const scale = chartScale(systolicTarget == null ? values : [...values, systolicTarget]);
  const height = tokens.chartHeight;
  const weekly = days.length <= 7;

  return (
    <View accessible accessibilityLabel={label} style={styles.chart} testID="readings-chart">
      <View style={styles.axis}>
        <Text style={styles.axisLabel}>{scale.high}</Text>
        <Text style={styles.axisLabel}>{scale.low}</Text>
      </View>
      <View style={styles.plotColumn}>
        <View style={[styles.plot, { height }]}>
          {systolicTarget != null && (
            <View
              testID="target-line"
              style={[styles.targetLine, { bottom: fraction(systolicTarget, scale) * height }]}
            />
          )}
          {days.map((day) => (
            <View key={day.date} style={styles.slot}>
              {day.average != null && (
                <View
                  testID={`bar-${day.date}`}
                  style={[
                    styles.bar,
                    {
                      bottom: fraction(day.average.diastolicMmhg, scale) * height,
                      height:
                        (fraction(day.average.systolicMmhg, scale) -
                          fraction(day.average.diastolicMmhg, scale)) *
                        height,
                    },
                  ]}
                />
              )}
            </View>
          ))}
        </View>
        <View style={styles.dates}>
          {weekly ? (
            days.map((day) => (
              <Text key={day.date} style={[styles.axisLabel, styles.slotLabel]}>
                {formatWeekdayShort(day.date, language)}
              </Text>
            ))
          ) : (
            <>
              <Text style={styles.axisLabel}>{formatDayMonth(days[0].date, language)}</Text>
              <Text style={styles.axisLabel}>
                {formatDayMonth(days[days.length - 1].date, language)}
              </Text>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    chart: { ...ltrLayout, flexDirection: 'row', gap: tokens.space.sm },
    axis: { justifyContent: 'space-between', paddingBottom: tokens.space.lg },
    axisLabel: {
      ...tokens.type.label,
      color: tokens.color.inkMuted,
      fontVariant: ['tabular-nums'],
      textAlign: 'center',
    },
    plotColumn: { flex: 1, gap: tokens.space.xs },
    plot: {
      flexDirection: 'row',
      borderBottomWidth: 1,
      borderStartWidth: 1,
      borderColor: tokens.color.outline,
    },
    slot: { flex: 1 },
    bar: {
      position: 'absolute',
      start: '20%',
      end: '20%',
      minHeight: tokens.space.xs,
      backgroundColor: tokens.color.primary,
    },
    targetLine: {
      position: 'absolute',
      start: 0,
      end: 0,
      borderTopWidth: 2,
      borderStyle: 'dashed',
      borderColor: tokens.color.ink,
    },
    dates: { flexDirection: 'row', justifyContent: 'space-between' },
    slotLabel: { flex: 1 },
  });
