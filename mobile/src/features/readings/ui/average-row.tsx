import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { ltrLayout } from '@/core/i18n/isolate';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import type { Average } from '../domain/summary';

export function AverageRow({ label, average }: { label: string; average: Average | null }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      accessible
      accessibilityLabel={
        average == null
          ? t('readings.noAverageLabel', { period: label })
          : t('readings.averageLabel', {
              period: label,
              systolic: average.systolicMmhg,
              diastolic: average.diastolicMmhg,
              count: average.count,
            })
      }
      style={styles.row}
    >
      <View style={styles.text}>
        <Text style={styles.label}>{label}</Text>
        {average != null && (
          <Text style={styles.count}>{t('readings.averageCount', { count: average.count })}</Text>
        )}
      </View>
      {average == null ? (
        <Text style={styles.none}>{t('readings.noAverage')}</Text>
      ) : (
        <View style={styles.ltr}>
          <Text style={styles.value}>
            {t('readings.averageValue', {
              systolic: average.systolicMmhg,
              diastolic: average.diastolicMmhg,
            })}
          </Text>
        </View>
      )}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: tokens.space.sm,
      paddingTop: tokens.space.md,
      borderTopWidth: 1,
      borderTopColor: tokens.color.divider,
    },
    text: { gap: tokens.space.xs, flexShrink: 1 },
    label: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    count: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    none: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    ltr: ltrLayout,
    value: { ...tokens.type.heading, color: tokens.color.ink },
  });
