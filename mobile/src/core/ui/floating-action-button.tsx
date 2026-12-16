import * as Haptics from 'expo-haptics';
import type { ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

export function FloatingActionButton({
  label,
  icon = 'plus',
  onPress,
  testID,
}: {
  label: string;
  icon?: ComponentProps<typeof Icon>['name'];
  onPress: () => void;
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      testID={testID}
      style={({ pressed, hovered }: Interaction) => [
        styles.button,
        (hovered || pressed) && styles.active,
        pressed && styles.pressed,
      ]}
    >
      <Icon name={icon} color={styles.label.color} />
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    button: {
      minHeight: tokens.primaryButtonHeight,
      minWidth: tokens.primaryButtonHeight,
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.lg,
      paddingVertical: tokens.space.sm,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.primary,
      ...tokens.elevation.floating,
    },
    active: { backgroundColor: tokens.color.primaryPressed },
    pressed: { transform: [{ scale: 0.97 }] },
    label: { ...tokens.type.button, color: tokens.color.onPrimary, flexShrink: 1 },
  });
