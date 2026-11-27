import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { useReminderLimit, useReminderPermission } from './use-medications';

export function ReminderNotices() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { permission, requestExactAlarm } = useReminderPermission();
  const { needed, limit } = useReminderLimit();
  const [lateHidden, setLateHidden] = useState(false);

  const overLimit = needed > limit && (
    <View style={styles.notice} testID="reminders-over-limit-notice">
      <Text style={styles.text}>
        {t('reminders.overLimit', { count: needed - limit, needed, limit })}
      </Text>
    </View>
  );
  if (permission == null) return overLimit || null;
  if (permission.notifications !== 'granted') {
    return (
      <>
        <View style={styles.notice} testID="reminders-off-notice">
          <Text style={styles.text}>{t('reminders.offNotice')}</Text>
          <SecondaryButton
            label={t('reminders.turnOn')}
            onPress={() => router.push('/reminders')}
          />
        </View>
        {overLimit}
      </>
    );
  }
  return (
    <>
      {!permission.exactAlarm && !lateHidden && (
        <View style={styles.notice} testID="reminders-late-notice">
          <Text style={styles.text}>{t('reminders.lateNotice')}</Text>
          <SecondaryButton
            label={t('reminders.allowExact')}
            onPress={() => void requestExactAlarm()}
          />
          <SecondaryButton label={t('reminders.hideNotice')} onPress={() => setLateHidden(true)} />
        </View>
      )}
      {overLimit}
    </>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    notice: {
      gap: tokens.space.sm,
      padding: tokens.space.md,
      borderStartWidth: 4,
      borderColor: tokens.color.nowMark,
      backgroundColor: tokens.color.surface,
    },
    text: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
  });
