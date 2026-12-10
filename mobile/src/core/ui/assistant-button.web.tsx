import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import type { Interaction } from './interaction';
import { RobotIcon } from './robot-icon';
import { usePulse } from './use-pulse';

// The emergency button's corner (decided 2026-12-10 by the product owner): bottom left in Arabic, bottom
// right in English, set explicitly because react-native-web does not mirror start and end on absolute positions.
export function AssistantButton() {
  const { t, i18n } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const pulse = usePulse();
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });
  return (
    <View
      pointerEvents="box-none"
      style={[styles.anchor, i18n.dir() === 'rtl' ? styles.left : styles.right]}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Pressable
          accessibilityRole="button"
          accessibilityHint={t('assistant.buttonHint')}
          onPress={() => router.push('/assistant')}
          testID="assistant-button"
          style={({ pressed, hovered }: Interaction) => [
            styles.pill,
            (hovered || pressed) && styles.active,
          ]}
        >
          <View style={styles.badge}>
            <RobotIcon color={tokens.color.primary} size={tokens.iconSize} />
          </View>
          <Text style={styles.label}>{t('assistant.buttonLabel')}</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    anchor: { position: 'absolute', bottom: tokens.space.lg },
    left: { left: tokens.space.md },
    right: { right: tokens.space.md },
    pill: {
      minHeight: tokens.primaryButtonHeight,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.sm,
      paddingStart: tokens.space.xs,
      paddingEnd: tokens.space.lg,
      paddingVertical: tokens.space.xs,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.primary,
      ...tokens.elevation.raised,
    },
    active: { backgroundColor: tokens.color.primaryPressed },
    badge: {
      width: tokens.touchTarget,
      height: tokens.touchTarget,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.surface,
    },
    label: { ...tokens.type.button, color: tokens.color.onPrimary },
  });
