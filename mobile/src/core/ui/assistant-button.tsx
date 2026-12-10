import { router, usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

// Beside the emergency bar, at its end, so it never covers or shrinks the call to 123 out of reach.
export function AssistantButton() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  if (usePathname() === '/assistant') return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t('assistant.buttonHint')}
      onPress={() => router.push('/assistant')}
      testID="assistant-button"
      style={({ pressed, hovered }: Interaction) => [
        styles.button,
        (hovered || pressed) && styles.active,
      ]}
    >
      <Icon name="chatbubbles" color={styles.label.color} />
      <Text style={styles.label}>{t('assistant.buttonLabel')}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    button: {
      minHeight: tokens.primaryButtonHeight,
      minWidth: tokens.primaryButtonHeight,
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.xs,
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.xs,
      backgroundColor: tokens.color.primary,
    },
    active: { backgroundColor: tokens.color.primaryPressed },
    label: {
      ...tokens.type.label,
      fontFamily: tokens.type.button.fontFamily,
      color: tokens.color.onPrimary,
      textAlign: 'center',
    },
  });
