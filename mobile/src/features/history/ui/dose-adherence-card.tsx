import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatNumber } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { addDays } from '@/features/medications/domain/local-time';
import { DoseHistoryList, useDosesSince } from '@/features/medications/ui/dose-history-list';
import { useToday } from '@/features/medications/ui/use-medications';

import { adherence } from '../domain/adherence';

const ADHERENCE_DAYS = 7;

export function DoseAdherenceCard() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const since = addDays(useToday(), 1 - ADHERENCE_DAYS);
  const counts = adherence(useDosesSince(since));
  return (
    <Card testID="dose-adherence">
      <Text accessibilityRole="header" style={styles.heading}>
        {t('history.dosesTitle')}
      </Text>
      <View
        accessible
        accessibilityLabel={t('history.adherence', counts)}
        style={styles.stats}
        testID="history-adherence"
      >
        {(['taken', 'skipped', 'missed'] as const).map((key) => (
          <View key={key} style={styles.stat}>
            <Text style={styles.statValue}>{formatNumber(counts[key], language)}</Text>
            <Text style={styles.statLabel}>{t(`history.stats.${key}`)}</Text>
          </View>
        ))}
      </View>
      <DoseHistoryList since={since} />
    </Card>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    stats: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
    stat: {
      flexGrow: 1,
      flexBasis: 0,
      minWidth: tokens.touchTarget * 2,
      alignItems: 'center',
      gap: tokens.space.xs,
      padding: tokens.space.md,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.sunken,
    },
    statValue: { ...tokens.type.heading, color: tokens.color.ink },
    statLabel: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'center' },
  });
