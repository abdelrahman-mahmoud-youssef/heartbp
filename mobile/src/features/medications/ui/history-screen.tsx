import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatDate, formatTime } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Screen } from '@/core/ui/screen';

import { useDoseHistory, useToday } from './use-medications';

export function HistoryScreen() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const { data: doses } = useDoseHistory(useToday());

  const days = new Map<string, typeof doses>();
  for (const dose of doses) {
    const date = dose.scheduledLocal.slice(0, 10);
    days.set(date, [...(days.get(date) ?? []), dose]);
  }

  return (
    <Screen testID="history-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('history.title')}
      </Text>
      {doses.length === 0 && <Text style={styles.body}>{t('history.empty')}</Text>}
      {[...days].map(([date, list]) => (
        <View key={date} style={styles.day}>
          <Text accessibilityRole="header" style={styles.date}>
            {formatDate(date, language)}
          </Text>
          {list.map((dose) => {
            const time = formatTime(dose.scheduledLocal.slice(11), language);
            const status = t(`today.status.${dose.status}`);
            return (
              <View
                key={dose.id}
                accessible
                accessibilityLabel={t('today.doseLabel', {
                  time,
                  name: dose.name,
                  dose: dose.doseText,
                  status,
                })}
                style={styles.row}
              >
                <Text style={styles.time}>{time}</Text>
                <Text style={styles.name}>{dose.name}</Text>
                <Text style={styles.dose}>{dose.doseText}</Text>
                <Text style={styles.status}>{status}</Text>
              </View>
            );
          })}
        </View>
      ))}
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.inkMuted, textAlign: 'auto' },
    day: {
      gap: tokens.space.sm,
      borderTopWidth: 1,
      borderColor: tokens.color.outline,
      paddingTop: tokens.space.md,
    },
    date: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    row: {
      gap: tokens.space.xs,
      paddingStart: tokens.space.md,
      borderStartWidth: 2,
      borderColor: tokens.color.outline,
    },
    time: {
      ...tokens.type.label,
      color: tokens.color.inkMuted,
      fontVariant: ['tabular-nums'],
      textAlign: 'auto',
    },
    name: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    dose: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    status: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
