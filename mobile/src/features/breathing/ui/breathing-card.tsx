import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { SecondaryButton } from '@/core/ui/secondary-button';

export function BreathingCard() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <Card testID="breathing-card">
      <Text accessibilityRole="header" style={styles.heading}>
        {t('breathing.title')}
      </Text>
      <Text style={styles.body}>{t('breathing.homeBody')}</Text>
      <SecondaryButton
        label={t('breathing.open')}
        icon="leaf-outline"
        onPress={() => router.push('/breathing')}
        testID="open-breathing"
      />
    </Card>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
