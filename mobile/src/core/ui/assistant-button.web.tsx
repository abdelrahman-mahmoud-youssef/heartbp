import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import type { Interaction } from './interaction';
import { RobotIcon } from './robot-icon';
import { usePulse } from './use-pulse';

// Icon only, in the emergency button's corner, set with left/right since react-native-web does not mirror end (product owner, 2026-12-10).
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
          accessibilityLabel={t('assistant.buttonLabel')}
          accessibilityHint={t('assistant.buttonHint')}
          onPress={() => router.push('/assistant')}
          testID="assistant-button"
          style={({ pressed, hovered }: Interaction) => [
            styles.pill,
            (hovered || pressed) && styles.active,
          ]}
        >
          <RobotIcon color={tokens.color.onPrimary} size={tokens.emergencyButtonHeight / 2} />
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
      width: tokens.emergencyButtonHeight,
      height: tokens.emergencyButtonHeight,
      minHeight: tokens.touchTarget,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
      borderWidth: 3,
      borderColor: tokens.color.accent,
      backgroundColor: tokens.color.primary,
      ...tokens.elevation.raised,
    },
    active: { backgroundColor: tokens.color.primaryPressed },
  });
