import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { isolateLtr } from '@/core/i18n/isolate';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Screen } from '@/core/ui/screen';

import { useDoseHistory, useToday } from './use-medications';

export function HistoryScreen() {
  const { t } = useTranslation();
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
          <View style={styles.ltr}>
            <Text accessibilityRole="header" style={styles.date}>
              {isolateLtr(date)}
            </Text>
          </View>
          {list.map((dose) => {
            const time = dose.scheduledLocal.slice(11);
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
                <View style={styles.ltr}>
                  <Text style={styles.time}>{isolateLtr(time)}</Text>
                </View>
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
    ltr: { direction: 'ltr', alignSelf: 'flex-start' },
    date: { ...tokens.type.heading, color: tokens.color.ink, fontVariant: ['tabular-nums'] },
    row: {
      gap: tokens.space.xs,
      paddingStart: tokens.space.md,
      borderStartWidth: 2,
      borderColor: tokens.color.outline,
    },
    time: { ...tokens.type.label, color: tokens.color.inkMuted, fontVariant: ['tabular-nums'] },
    name: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    dose: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    status: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
