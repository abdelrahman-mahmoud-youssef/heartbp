import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text } from 'react-native';

import { formatTime } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { PageHeader } from '@/core/ui/page-header';
import { PickerField } from '@/core/ui/picker-field';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { useMeasuringReminder } from './use-medications';

const DEFAULT_REMINDER_TIME = '08:00';

export function ReminderSettingsScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <Screen back testID="reminder-settings-screen">
      <PageHeader title={t('more.remindersTitle')} />
      {Platform.OS === 'web' ? (
        <Card>
          <Text style={styles.muted}>{t('medications.remindersFromPhone')}</Text>
        </Card>
      ) : (
        <>
          <Card>
            <SecondaryButton
              label={t('more.remindersAllow')}
              icon="notifications-outline"
              onPress={() => router.push('/reminders')}
              testID="open-reminders-permission"
            />
          </Card>
          <Card>
            <MeasuringReminder />
          </Card>
        </>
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
  });
