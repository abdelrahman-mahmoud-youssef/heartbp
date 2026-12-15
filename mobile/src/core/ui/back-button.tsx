import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

export function leavePage() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export function BackButton({ kind = 'back' }: { kind?: 'back' | 'close' }) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const close = kind === 'close';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={leavePage}
      testID={close ? 'close-page' : 'back'}
      style={({ pressed, hovered }: Interaction) => [
        styles.button,
        (hovered || pressed) && styles.active,
      ]}
    >
      <Icon name={close ? 'close' : 'arrow-back'} color={tokens.color.ink} directional={!close} />
      <Text style={styles.label}>{close ? t('common.close') : t('common.back')}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    button: {
      minHeight: tokens.touchTarget,
      minWidth: tokens.touchTarget,
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.xs,
      paddingStart: tokens.space.sm,
      paddingEnd: tokens.space.md,
      borderRadius: tokens.radius.pill,
    },
    active: { backgroundColor: tokens.color.sunken },
    label: { ...tokens.type.button, color: tokens.color.ink, flexShrink: 1 },
  });
