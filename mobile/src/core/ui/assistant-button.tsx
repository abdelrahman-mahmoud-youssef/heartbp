import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';
import { usePulse } from './use-pulse';

// Where the emergency bar was (decided 2026-12-10 by the product owner): the chat opens with the call to 123 first.
export function AssistantButton() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const pulse = usePulse();
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t('assistant.buttonHint')}
      onPress={() => router.push('/assistant')}
      testID="assistant-button"
      style={({ pressed, hovered }: Interaction) => [
        styles.bar,
        (hovered || pressed) && styles.active,
      ]}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Icon name="sparkles" color={styles.label.color} />
      </Animated.View>
      <Text style={styles.label}>{t('assistant.buttonLabel')}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    bar: {
      minHeight: tokens.primaryButtonHeight,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.sm,
      backgroundColor: tokens.color.primary,
    },
    active: { backgroundColor: tokens.color.primaryPressed },
    label: { ...tokens.type.button, color: tokens.color.onPrimary, textAlign: 'center' },
  });
