import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

const openEmergency = () => router.push('/emergency');
const SWINGS = [-1, 1, -0.8, 0.8, -0.5, 0.5, 0];

// Arabic puts it bottom left and English bottom right, set explicitly because react-native-web
// does not mirror start and end on absolute positions. One short shake when the page opens draws the eye, then it stays still: motion that starts on
// its own must stop within 5 seconds (WCAG 2.2.2), and none at all with reduced motion.
export function EmergencyBar({ onPress = openEmergency }: { onPress?: () => void }) {
  const { t, i18n } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const [swing] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (tokens.motion.quick === 0) return;
    const step = tokens.motion.quick / 2;
    const shake = Animated.sequence(
      SWINGS.map((toValue) =>
        Animated.timing(swing, { toValue, duration: step, useNativeDriver: false }),
      ),
    );
    const run = Animated.sequence([shake, Animated.delay(tokens.motion.standard), shake]);
    run.start();
    return () => run.stop();
  }, [swing, tokens.motion.quick, tokens.motion.standard]);

  const rotate = swing.interpolate({ inputRange: [-1, 1], outputRange: ['-14deg', '14deg'] });

  return (
    <View
      pointerEvents="box-none"
      style={[styles.anchor, i18n.dir() === 'rtl' ? styles.left : styles.right]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityHint={t('emergencyBar.hint')}
        onPress={onPress}
        testID="emergency-bar"
        style={styles.target}
      >
        {({ pressed, hovered }: Interaction) => (
          <>
            <Animated.View
              style={[
                styles.circle,
                (hovered || pressed) && styles.active,
                { transform: [{ rotate }] },
              ]}
            >
              <Icon name="call" color={tokens.color.onStatusSevere} />
            </Animated.View>
            <Text style={styles.label}>{t('emergencyBar.label')}</Text>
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
      backgroundColor: tokens.color.emergency,
      boxShadow: `0 0 0 6px ${tokens.color.statusSevereSoft}, 0 12px 24px -10px ${tokens.color.emergency}`,
    },
    active: { backgroundColor: tokens.color.emergencyPressed },
    label: {
      ...tokens.type.label,
      fontFamily: tokens.type.button.fontFamily,
      color: tokens.color.emergency,
      textAlign: 'center',
      paddingHorizontal: tokens.space.sm,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.surface,
    },
  });
