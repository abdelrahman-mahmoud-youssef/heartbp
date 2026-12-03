import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatDayMonth, formatWeekdayShort } from '@/core/i18n/format';
import { ltrLayout } from '@/core/i18n/isolate';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { chartScale, fraction } from '../domain/chart-scale';
import type { Day } from '../domain/daily-averages';

const GRID_STEP = 20;

function gridValues({ low, high }: { low: number; high: number }): number[] {
  const values: number[] = [];
  for (let v = Math.ceil(low / GRID_STEP) * GRID_STEP; v <= high; v += GRID_STEP) values.push(v);
  return values;
}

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
  const at = (value: number) => fraction(value, scale) * height;
  const middle = days[Math.floor(days.length / 2)];

  return (
    <View accessible accessibilityLabel={label} style={styles.chart} testID="readings-chart">
      <View style={styles.body}>
        <View style={[styles.axis, { height }]}>
          {gridValues(scale).map((value) => (
            <Text key={value} style={[styles.axisLabel, styles.gridLabel, { bottom: at(value) }]}>
              {value}
            </Text>
          ))}
        </View>
        <View style={[styles.plot, { height }]}>
          {gridValues(scale).map((value) => (
            <View key={value} style={[styles.gridLine, { bottom: at(value) }]} />
          ))}
          {systolicTarget != null && (
            <View
              testID="target-line"
              style={[styles.targetLine, { bottom: at(systolicTarget) }]}
            />
          )}
          {days.map((day) => (
            <View key={day.date} style={styles.slot}>
              {day.average != null && (
                <View
                  testID={`bar-${day.date}`}
                  style={[
                    styles.bar,
                    weekly && styles.barWide,
                    {
                      bottom: at(day.average.diastolicMmhg),
                      height: at(day.average.systolicMmhg) - at(day.average.diastolicMmhg),
                    },
                  ]}
                />
              )}
            </View>
          ))}
        </View>
        <View style={[styles.axis, { height }]}>
          {systolicTarget != null && (
            <Text style={[styles.axisLabel, styles.targetLabel, { bottom: at(systolicTarget) }]}>
              {systolicTarget}
            </Text>
          )}
        </View>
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
            <Text style={styles.axisLabel}>{formatDayMonth(middle.date, language)}</Text>
            <Text style={styles.axisLabel}>
              {formatDayMonth(days[days.length - 1].date, language)}
            </Text>
          </>
        )}
      </View>
    </View>
  );
}

const makeStyles = (tokens: Tokens) => {
  const centred = {
    position: 'absolute',
    start: 0,
    end: 0,
    marginBottom: -(tokens.type.label.lineHeight ?? 0) / 2,
  } as const;
  return StyleSheet.create({
    chart: { ...ltrLayout, gap: tokens.space.sm },
    body: { flexDirection: 'row', gap: tokens.space.sm },
    axis: { width: tokens.space.xl },
    axisLabel: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'center' },
    gridLabel: centred,
    targetLabel: { ...centred, color: tokens.color.accentInk },
    plot: { flex: 1, flexDirection: 'row' },
    gridLine: {
      position: 'absolute',
      start: 0,
      end: 0,
      borderTopWidth: 1,
      borderColor: tokens.color.divider,
    },
    slot: { flex: 1, alignItems: 'center' },
    bar: {
      position: 'absolute',
      width: '55%',
      maxWidth: tokens.space.md,
      minHeight: tokens.space.sm,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.chartBar,
    },
    barWide: { maxWidth: tokens.space.xl },
    targetLine: {
      position: 'absolute',
      start: 0,
      end: 0,
      borderTopWidth: 2,
      borderStyle: 'dashed',
      borderColor: tokens.color.accentInk,
    },
    dates: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginHorizontal: tokens.space.xl + tokens.space.sm,
    },
    slotLabel: { flex: 1 },
  });
};
