import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { ReadingStatusLine, ReadingValue, readingWhen } from './reading-display';
import { useEvaluatedReadings } from './use-readings';

// Today shows the latest reading and its status; the screen's primary action stays its own.
export function LatestReading() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const latest = useEvaluatedReadings().readings[0];

  return (
    <View style={styles.block} testID="latest-reading">
      <Text accessibilityRole="header" style={styles.heading}>
        {t('readings.today.title')}
      </Text>
      {latest == null ? (
        <Text style={styles.body}>{t('readings.today.none')}</Text>
      ) : (
        <>
          <Text style={styles.when}>{readingWhen(latest.measuredAt, language)}</Text>
          <ReadingValue {...latest} />
          <ReadingStatusLine status={latest.status} testID="latest-reading-status" />
        </>
      )}
      <SecondaryButton
        label={t('readings.add')}
        onPress={() => router.push('/reading/new')}
        testID="today-add-reading"
      />
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    block: {
      gap: tokens.space.sm,
      padding: tokens.space.md,
      borderWidth: 1,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
    },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    when: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
