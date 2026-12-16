import * as Haptics from 'expo-haptics';
import type { ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';
import { useLayout } from './layout';

export function PrimaryButton({
  label,
  onPress,
  icon,
  disabled = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  icon?: ComponentProps<typeof Icon>['name'];
  disabled?: boolean;
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const { medium } = useLayout();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      testID={testID}
      style={({ pressed, hovered }: Interaction) => [
        styles.button,
        medium && styles.fitContent,
        hovered && styles.hovered,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {icon != null && <Icon name={icon} color={styles.label.color} />}
      <Text style={[styles.label, disabled && styles.disabledLabel]}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    button: {
      minHeight: tokens.primaryButtonHeight,
      minWidth: tokens.touchTarget,
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.xl,
      paddingVertical: tokens.space.sm,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.primary,
    },
    fitContent: { alignSelf: 'flex-start' },
    hovered: { backgroundColor: tokens.color.primaryPressed },
    pressed: { backgroundColor: tokens.color.primaryPressed, transform: [{ scale: 0.98 }] },
    disabled: { backgroundColor: tokens.color.sunken },
    disabledLabel: { color: tokens.color.inkMuted },
    label: {
      ...tokens.type.button,
      color: tokens.color.onPrimary,
      textAlign: 'center',
      flexShrink: 1,
    },
  });
