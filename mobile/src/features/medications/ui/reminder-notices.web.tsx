import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

export function ReminderNotices() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.notice} testID="reminders-phone-notice">
      <Text style={styles.text}>{t('medications.remindersFromPhone')}</Text>
    </View>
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
