import { useTranslation } from 'react-i18next';
import { Image, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import onDark from '../../../assets/images/logo-on-dark.png';
import onLight from '../../../assets/images/logo-on-light.png';

export function Logo({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.logo}>
      <Image
        source={tone === 'dark' ? onDark : onLight}
        accessibilityIgnoresInvertColors
        aria-hidden
        style={styles.mark}
      />
      <Text style={[styles.name, tone === 'dark' && styles.nameOnDark]}>{t('nav.brand')}</Text>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    logo: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
    mark: { width: tokens.logoSize, height: tokens.logoSize },
    name: { ...tokens.type.heading, color: tokens.color.ink },
    nameOnDark: { color: tokens.color.onRail },
  });
