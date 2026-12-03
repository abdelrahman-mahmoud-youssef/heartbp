import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { useLayout } from '@/core/ui/layout';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { ReadingStatusLine, ReadingValue, readingWhen } from './reading-display';
import { useEvaluatedReadings } from './use-readings';

// Today shows the latest reading and its status; the screen's primary action stays its own.
export function LatestReading() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const { medium, wide } = useLayout();
  const latest = useEvaluatedReadings().readings[0];

  return (
    <Card tone="hero" style={styles.card} testID="latest-reading">
      <View style={styles.mark} />
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.heading}>
          {t('readings.today.title')}
        </Text>
        {latest != null && (
          <Text style={styles.when}>{readingWhen(latest.measuredAt, language)}</Text>
        )}
      </View>
      {latest == null ? (
        <Text style={styles.body}>{t('readings.today.none')}</Text>
      ) : (
        <>
          <ReadingValue {...latest} size={wide ? 'hero' : 'large'} tone="onDark" />
          <ReadingStatusLine status={latest.status} testID="latest-reading-status" />
        </>
      )}
      <View style={medium ? styles.actions : styles.actionsStacked}>
        <OnDarkPrimary
          label={t('readings.add')}
          onPress={() => router.push('/reading/new')}
          testID="today-add-reading"
        />
        <SecondaryButton
          label={t('clinical.symptoms.open')}
          tone="onDark"
          onPress={() => router.push('/symptoms')}
          testID="open-symptoms"
        />
      </View>
    </Card>
  );
}

function OnDarkPrimary(props: { label: string; onPress: () => void; testID: string }) {
  return <SecondaryButton {...props} icon="add" tone="onDarkFilled" />;
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    card: { gap: tokens.space.lg },
    mark: {
      position: 'absolute',
      top: -tokens.space.xxxl,
      start: -tokens.space.xxxl,
      width: tokens.space.xxxl * 3,
      height: tokens.space.xxxl * 3,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.accent,
      opacity: 0.22,
    },
    head: { gap: tokens.space.xs },
    heading: { ...tokens.type.heading, color: tokens.color.onRail, textAlign: 'auto' },
    when: { ...tokens.type.label, color: tokens.color.onRailMuted, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.onRail, textAlign: 'auto' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
    actionsStacked: { gap: tokens.space.sm },
  });
