import { Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

export function ToggleChip({
  label,
  accessibilityLabel,
  checked,
  onToggle,
  testID,
}: {
  label: string;
  accessibilityLabel?: string;
  checked: boolean;
  onToggle: () => void;
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked }}
      aria-checked={checked}
      onPress={onToggle}
      testID={testID}
      style={({ pressed, hovered }: Interaction) => [
        styles.chip,
        hovered && !checked && styles.hovered,
        checked && styles.checked,
        pressed && styles.pressed,
      ]}
    >
      {checked && (
        <Icon name="checkmark" color={styles.textChecked.color} size={styles.icon.width} />
      )}
      <Text style={[styles.text, checked && styles.textChecked]}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    chip: {
      minHeight: tokens.touchTarget,
      minWidth: tokens.touchTarget,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.xs,
      paddingHorizontal: tokens.space.md,
      borderWidth: 2,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.surface,
    },
    hovered: { borderColor: tokens.color.ink },
    checked: { borderColor: tokens.color.primary, backgroundColor: tokens.color.primary },
    text: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'center' },
    textChecked: { color: tokens.color.onPrimary },
    icon: { width: tokens.iconSizeSmall },
    pressed: { transform: [{ scale: 0.97 }] },
  });
