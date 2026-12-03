import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { formatTime } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { PickerField } from '@/core/ui/picker-field';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { ltrLayout } from '@/core/i18n/isolate';
import { useMeasuringReminder } from '@/features/medications/ui/use-medications';

import { clinicalDefaults } from '../domain/clinical-data';
import { averageSince, showsTrend, type Average } from '../domain/summary';
import { ReadingStatusLine, ReadingValue, readingWhen } from './reading-display';
import { useEvaluatedReadings } from './use-readings';

const DEFAULT_REMINDER_TIME = '08:00';

export function ReadingsScreen() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const { readings, targets } = useEvaluatedReadings();
  const now = new Date();
  const trend = showsTrend(readings, now, clinicalDefaults.trend);

  return (
    <Screen testID="readings-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('readings.title')}
      </Text>

      {trend && (
        <Text accessibilityLiveRegion="polite" style={styles.notice} testID="trend-notice">
          {targets == null ? t('clinical.trend.withoutTargets') : t('clinical.trend.aboveTarget')}
        </Text>
      )}
      {targets == null && (
        <Text style={styles.body} testID="no-targets-notice">
          {t('clinical.noTargets')}
        </Text>
      )}

      <View style={styles.averages}>
        <AverageBlock label={t('readings.average7')} average={averageSince(readings, now, 7)} />
        <AverageBlock label={t('readings.average30')} average={averageSince(readings, now, 30)} />
      </View>

      {readings.length === 0 ? (
        <Text style={styles.body}>{t('readings.empty')}</Text>
      ) : (
        <View style={styles.list}>
          {readings.map((reading) => (
            <View key={reading.id} style={styles.row} testID={`reading-${reading.id}`}>
              <Text style={styles.when}>{readingWhen(reading.measuredAt, language)}</Text>
              <ReadingValue {...reading} size="compact" />
              <ReadingStatusLine status={reading.status} testID={`status-${reading.id}`} />
            </View>
          ))}
        </View>
      )}

      <PrimaryButton
        label={t('readings.add')}
        onPress={() => router.push('/reading/new')}
        testID="add-reading"
      />
      <SecondaryButton
        label={t('readings.targets')}
        onPress={() => router.push('/targets')}
        testID="open-targets"
      />
      <SecondaryButton
        label={t('readings.emergencyNumber')}
        onPress={() => router.push('/emergency-number')}
        testID="open-emergency-number"
      />

      {Platform.OS === 'web' ? (
        <Text style={styles.body}>{t('medications.remindersFromPhone')}</Text>
      ) : (
        <MeasuringReminder />
      )}
    </Screen>
  );
}

function MeasuringReminder() {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const language = toLanguage(i18n.language);
  const [reminderTime, setReminderTime] = useMeasuringReminder();
  return (
    <>
      <Text accessibilityRole="header" style={styles.heading}>
        {t('readings.measuringReminder')}
      </Text>
      <Text style={styles.body}>{t('readings.measuringReminderHint')}</Text>
      {reminderTime != null && (
        <PickerField
          label={t('readings.measuringReminderTime')}
          value={timeAsDate(reminderTime)}
          displayValue={formatTime(reminderTime, language)}
          mode="time"
          onChange={(date) => setReminderTime(timeOf(date))}
          testID="measuring-reminder-time"
        />
      )}
      <SecondaryButton
        label={
          reminderTime == null
            ? t('readings.measuringReminderOn')
            : t('readings.measuringReminderOff')
        }
        onPress={() => setReminderTime(reminderTime == null ? DEFAULT_REMINDER_TIME : null)}
        testID="toggle-measuring-reminder"
      />
    </>
  );
}

function AverageBlock({ label, average }: { label: string; average: Average | null }) {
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
      style={styles.average}
    >
      <Text style={styles.label}>{label}</Text>
      {average == null ? (
        <Text style={styles.body}>{t('readings.noAverage')}</Text>
      ) : (
        <>
          <View style={styles.ltr}>
            <Text style={styles.averageValue}>
              {t('readings.averageValue', {
                systolic: average.systolicMmhg,
                diastolic: average.diastolicMmhg,
              })}
            </Text>
          </View>
          <Text style={styles.label}>{t('readings.averageCount', { count: average.count })}</Text>
        </>
      )}
    </View>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
const timeOf = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
function timeAsDate(time: string): Date {
  const [hours, minutes] = time.split(':').map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date;
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    label: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    notice: {
      ...tokens.type.body,
      color: tokens.color.ink,
      textAlign: 'auto',
      padding: tokens.space.md,
      borderWidth: 2,
      borderColor: tokens.color.nowMark,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.nowSoft,
    },
    averages: { gap: tokens.space.sm },
    average: {
      gap: tokens.space.xs,
      padding: tokens.space.md,
      borderWidth: 1,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
    },
    ltr: { ...ltrLayout, alignItems: 'flex-start' },
    averageValue: {
      ...tokens.type.heading,
      fontVariant: ['tabular-nums'],
      color: tokens.color.ink,
    },
    list: { gap: tokens.space.sm },
    row: {
      gap: tokens.space.xs,
      paddingVertical: tokens.space.sm,
      borderBottomWidth: 1,
      borderBottomColor: tokens.color.outline,
    },
    when: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
