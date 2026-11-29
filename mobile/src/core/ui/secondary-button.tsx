import { Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

export function SecondaryButton({
  label,
  accessibilityLabel,
  onPress,
  tone = 'normal',
  disabled = false,
  testID,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  tone?: 'normal' | 'destructive';
  disabled?: boolean;
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        tone === 'destructive' && styles.destructiveBorder,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.label, tone === 'destructive' && styles.destructiveLabel]}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    button: {
      minHeight: tokens.touchTarget,
      minWidth: tokens.touchTarget,
      alignSelf: 'stretch',
      justifyContent: 'center',
      paddingHorizontal: tokens.space.lg,
      paddingVertical: tokens.space.sm,
      borderRadius: tokens.radius.control,
      borderWidth: 2,
      borderColor: tokens.color.primary,
      backgroundColor: tokens.color.surface,
    },
    destructiveBorder: { borderColor: tokens.color.destructive },
    disabled: { borderColor: tokens.color.outline },
    pressed: { opacity: tokens.pressedOpacity },
    label: { ...tokens.type.button, color: tokens.color.primary, textAlign: 'center' },
    destructiveLabel: { color: tokens.color.destructive },
  });
