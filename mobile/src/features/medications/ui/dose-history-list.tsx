import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatDate, formatTime } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Icon } from '@/core/ui/icon';
import { pageOf, Pagination } from '@/core/ui/pagination';

import type { LocalDate } from '../domain/local-time';
import { doseStatusLook } from './today-doses';
import { useDoseHistory, useToday } from './use-medications';

const DAYS_PER_PAGE = 5;

export function useDosesSince(since: LocalDate) {
  const { data } = useDoseHistory(useToday());
  return data.filter((dose) => dose.scheduledLocal.slice(0, 10) >= since);
}

export function DoseHistoryList({ since }: { since: LocalDate }) {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const { dosesPage } = useLocalSearchParams<{ dosesPage?: string }>();
  const doses = useDosesSince(since);

  const days = new Map<string, typeof doses>();
  for (const dose of doses) {
    const date = dose.scheduledLocal.slice(0, 10);
    days.set(date, [...(days.get(date) ?? []), dose]);
  }
  const current = pageOf([...days], Number(dosesPage ?? 1), DAYS_PER_PAGE);

  return (
    <View style={styles.list} testID="dose-history">
      {doses.length === 0 && <Text style={styles.body}>{t('history.empty')}</Text>}
      {current.items.map(([date, list], index) => (
        <View key={date} style={[styles.day, index > 0 && styles.divided]}>
          <Text accessibilityRole="header" style={styles.date}>
            {formatDate(date, language)}
          </Text>
          {list.map((dose) => {
            const time = formatTime(dose.scheduledLocal.slice(11), language);
            const status = t(`today.status.${dose.status}`);
            const look = doseStatusLook[dose.status];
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
                <View style={styles.text}>
                  <Text style={styles.name}>{dose.name}</Text>
                  <Text style={styles.dose}>{dose.doseText}</Text>
                </View>
                <View style={styles.status}>
                  <Icon
                    name={look.icon}
                    color={tokens.color[look.color]}
                    size={tokens.iconSizeSmall}
                  />
                  <Text style={[styles.statusText, { color: tokens.color[look.color] }]}>
                    {status}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      ))}
      <Pagination
        page={current.page}
        pages={current.pages}
        onChange={(page) => router.setParams({ dosesPage: String(page) })}
        testID="dose-pages"
      />
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    list: { gap: tokens.space.md },
    body: { ...tokens.type.bodyLarge, color: tokens.color.inkMuted, textAlign: 'auto' },
    day: { gap: tokens.space.sm },
    divided: {
      paddingTop: tokens.space.md,
      borderTopWidth: 1,
      borderTopColor: tokens.color.divider,
    },
    date: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.space.md },
    time: { ...tokens.type.button, color: tokens.color.ink, textAlign: 'auto' },
    text: { flex: 1, minWidth: tokens.space.xxxl * 2 },
    name: {
      ...tokens.type.body,
      color: tokens.color.ink,
      alignSelf: 'flex-start',
      textAlign: 'auto',
    },
    dose: {
      ...tokens.type.label,
      color: tokens.color.inkMuted,
      alignSelf: 'flex-start',
      textAlign: 'auto',
    },
    status: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs },
    statusText: { ...tokens.type.label, textAlign: 'auto' },
  });
