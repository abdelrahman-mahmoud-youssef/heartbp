import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { formatTime } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { Columns } from '@/core/ui/columns';
import { Notice } from '@/core/ui/notice';
import { PageHeader } from '@/core/ui/page-header';
import { pageOf, Pagination } from '@/core/ui/pagination';
import { PickerField } from '@/core/ui/picker-field';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { useMeasuringReminder } from '@/features/medications/ui/use-medications';

import { clinicalDefaults } from '../domain/clinical-data';
import { averageSince, showsTrend } from '../domain/summary';
import { AverageRow } from './average-row';
import { ReadingStatusLine, ReadingValue, readingWhen } from './reading-display';
import { useEvaluatedReadings } from './use-readings';

const DEFAULT_REMINDER_TIME = '08:00';
const PAGE_SIZE = 10;

export function ReadingsScreen() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const { page } = useLocalSearchParams<{ page?: string }>();
  const { readings, targets } = useEvaluatedReadings();
  const now = new Date();
  const trend = showsTrend(readings, now, clinicalDefaults.trend);
  const current = pageOf(readings, Number(page ?? 1), PAGE_SIZE);

  return (
    <Screen testID="readings-screen" size="full">
      <PageHeader title={t('readings.title')} settings>
        <View style={styles.headerAction}>
          <PrimaryButton
            label={t('readings.add')}
            icon="add"
            onPress={() => router.push('/reading/new')}
            testID="add-reading"
          />
        </View>
      </PageHeader>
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
        <View style={styles.side}>
          <Card>
            <View>
              <AverageRow label={t('readings.average7')} average={averageSince(readings, now, 7)} />
              <View style={styles.gap} />
              <AverageRow
                label={t('readings.average30')}
                average={averageSince(readings, now, 30)}
              />
            </View>
            <SecondaryButton
              label={t('readings.targets')}
              icon="create-outline"
              onPress={() => router.push('/targets')}
              testID="open-targets"
            />
            <SecondaryButton
              label={t('readings.emergencyNumber')}
              icon="call-outline"
              onPress={() => router.push('/emergency-number')}
              testID="open-emergency-number"
            />
          </Card>
          <Card>
            {Platform.OS === 'web' ? (
              <Text style={styles.muted}>{t('medications.remindersFromPhone')}</Text>
            ) : (
              <MeasuringReminder />
            )}
          </Card>
        </View>
      </Columns>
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
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    muted: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
    headerAction: { alignItems: 'flex-start' },
    side: { gap: tokens.space.lg },
    gap: { height: tokens.space.md },
    row: { gap: tokens.space.sm, paddingVertical: tokens.space.md },
    divided: { borderTopWidth: 1, borderTopColor: tokens.color.divider },
    when: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
