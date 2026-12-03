import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { ltrLayout } from '@/core/i18n/isolate';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { averageSince } from '../domain/summary';
import { AverageRow } from './average-row';
import { useEvaluatedReadings } from './use-readings';

export function TargetSummary() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { readings, targets } = useEvaluatedReadings();
  const now = new Date();
  return (
    <Card style={styles.card} testID="target-summary">
      <Text accessibilityRole="header" style={styles.heading}>
        {t('readings.targets')}
      </Text>
      {targets == null ? (
        <Text style={styles.body}>{t('clinical.noTargets')}</Text>
      ) : (
        <View style={styles.ltr}>
          <Text style={styles.value}>
            {t('readings.averageValue', {
              systolic: targets.systolicUpperMmhg,
              diastolic: targets.diastolicUpperMmhg,
            })}
          </Text>
        </View>
      )}
      <View>
        <AverageRow label={t('readings.average7')} average={averageSince(readings, now, 7)} />
        <View style={styles.gap} />
        <AverageRow label={t('readings.average30')} average={averageSince(readings, now, 30)} />
      </View>
      <SecondaryButton
        label={t('readings.targets')}
        icon="create-outline"
        onPress={() => router.push('/targets')}
        testID="today-open-targets"
      />
    </Card>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    card: { flexGrow: 1 },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
    ltr: { ...ltrLayout, alignItems: 'flex-start' },
    value: { ...tokens.type.title, color: tokens.color.ink },
    gap: { height: tokens.space.md },
  });
