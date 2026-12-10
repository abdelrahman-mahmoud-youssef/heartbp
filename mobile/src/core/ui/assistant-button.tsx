import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import type { Interaction } from './interaction';
import { RobotIcon } from './robot-icon';
import { usePulse } from './use-pulse';

// Where the emergency bar was (decided 2026-12-10 by the product owner): the chat opens with the call to 123 first.
export function AssistantButton() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const pulse = usePulse();
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.15] });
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
      <Animated.View style={[styles.badge, { transform: [{ scale }] }]}>
        <RobotIcon color={styles.label.color} size={styles.badge.width * 0.62} />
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
      gap: tokens.space.md,
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.xs,
      backgroundColor: tokens.color.primary,
      borderTopWidth: 3,
      borderTopColor: tokens.color.accent,
    },
    active: { backgroundColor: tokens.color.primaryPressed },
    badge: {
      width: tokens.touchTarget,
      height: tokens.touchTarget,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.accentInk,
      borderWidth: 2,
      borderColor: tokens.color.accent,
    },
    label: { ...tokens.type.button, color: tokens.color.onPrimary, textAlign: 'center' },
  });
