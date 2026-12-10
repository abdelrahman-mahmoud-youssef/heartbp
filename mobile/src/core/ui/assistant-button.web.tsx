import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';
import { usePulse } from './use-pulse';

// The emergency button's corner (decided 2026-12-10 by the product owner): bottom left in Arabic, bottom
// right in English, set explicitly because react-native-web does not mirror start and end on absolute positions.
export function AssistantButton() {
  const { t, i18n } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const pulse = usePulse();
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] });
  return (
    <View
      pointerEvents="box-none"
      style={[styles.anchor, i18n.dir() === 'rtl' ? styles.left : styles.right]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityHint={t('assistant.buttonHint')}
        onPress={() => router.push('/assistant')}
        testID="assistant-button"
        style={styles.target}
      >
        {({ pressed, hovered }: Interaction) => (
          <>
            <Animated.View
              style={[
                styles.circle,
                (hovered || pressed) && styles.active,
                { transform: [{ scale }] },
              ]}
            >
              <Icon name="sparkles" color={tokens.color.onPrimary} />
            </Animated.View>
            <Text style={styles.label}>{t('assistant.buttonLabel')}</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    anchor: { position: 'absolute', bottom: tokens.space.lg },
    left: { left: tokens.space.lg },
    right: { right: tokens.space.lg },
    target: { alignItems: 'center', gap: tokens.space.xs, padding: tokens.space.xs },
    circle: {
      width: tokens.emergencyButtonHeight,
      height: tokens.emergencyButtonHeight,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.primary,
      boxShadow: `0 0 0 6px ${tokens.color.accentSoft}`,
    },
    active: { backgroundColor: tokens.color.primaryPressed },
    label: {
      ...tokens.type.label,
      fontFamily: tokens.type.button.fontFamily,
      color: tokens.color.ink,
      textAlign: 'center',
    },
  });
