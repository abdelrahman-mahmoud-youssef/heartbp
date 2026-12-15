import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { useReminderPermission } from './use-medications';

// Asked in order, each after its own explanation: notifications, then exact alarms on Android.
export function RemindersScreen({ onDone }: { onDone?: () => void } = {}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { requestNotifications, requestExactAlarm } = useReminderPermission();
  const [step, setStep] = useState<'notifications' | 'exactAlarm' | 'denied'>('notifications');

  const done = onDone ?? (() => router.back());

  if (step === 'denied') {
    return (
      <Screen back={onDone == null} testID="reminders-screen" sheet>
        <Text accessibilityRole="header" style={styles.title}>
          {t('reminders.title')}
        </Text>
        <Text style={styles.body}>{t('reminders.denied')}</Text>
        <SecondaryButton label={t('common.continue')} onPress={done} />
      </Screen>
    );
  }

  if (step === 'exactAlarm') {
    return (
      <Screen back={onDone == null} testID="reminders-screen" sheet>
        <Text accessibilityRole="header" style={styles.title}>
          {t('reminders.exactTitle')}
        </Text>
        <Text style={styles.body}>{t('reminders.exactBody')}</Text>
        <PrimaryButton
          label={t('reminders.openSettings')}
          onPress={() => void requestExactAlarm().finally(done)}
        />
        <SecondaryButton label={t('reminders.notNow')} onPress={done} />
      </Screen>
    );
  }

  return (
    <Screen back={onDone == null} testID="reminders-screen" sheet>
      <Text accessibilityRole="header" style={styles.title}>
        {t('reminders.title')}
      </Text>
      <Text style={styles.body}>{t('reminders.body')}</Text>
      <PrimaryButton
        label={t('reminders.allow')}
        testID="allow-reminders"
        onPress={() =>
          void requestNotifications().then((result) => {
            if (result !== 'granted') setStep('denied');
            else if (Platform.OS === 'android') setStep('exactAlarm');
            else done();
          })
        }
      />
      <SecondaryButton label={t('reminders.notNow')} onPress={done} />
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
  });
