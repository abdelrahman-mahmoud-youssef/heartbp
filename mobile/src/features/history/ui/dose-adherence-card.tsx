import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { addDays } from '@/features/medications/domain/local-time';
import { DoseHistoryList, useDosesSince } from '@/features/medications/ui/dose-history-list';
import { useToday } from '@/features/medications/ui/use-medications';

import { adherence } from '../domain/adherence';

const ADHERENCE_DAYS = 7;

export function DoseAdherenceCard() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const since = addDays(useToday(), 1 - ADHERENCE_DAYS);
  const counts = adherence(useDosesSince(since));
  return (
    <Card testID="dose-adherence">
      <Text accessibilityRole="header" style={styles.heading}>
        {t('history.dosesTitle')}
      </Text>
      <Text style={styles.body} testID="history-adherence">
        {t('history.adherence', counts)}
      </Text>
      <DoseHistoryList since={since} />
    </Card>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
  });
