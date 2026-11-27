import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';

export function HomeScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);

  return (
    <Screen testID="home-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('home.title')}
      </Text>
      <Text style={styles.body}>{t('home.body')}</Text>
      <SecondaryButton label={t('home.account')} onPress={() => router.push('/account')} />
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
