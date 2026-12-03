import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

export function CheckboxRow({
  label,
  checked,
  onToggle,
  testID,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      aria-checked={checked}
      onPress={onToggle}
      testID={testID}
      style={({ pressed, hovered }: Interaction) => [
        styles.row,
        hovered && styles.hovered,
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.box, checked && styles.boxChecked]}>
        {checked && <Icon name="checkmark" color={styles.check.color} size={styles.icon.width} />}
      </View>
      <Text style={styles.text}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    row: {
      minHeight: tokens.touchTarget,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.md,
      paddingVertical: tokens.space.xs,
      paddingHorizontal: tokens.space.sm,
      marginHorizontal: -tokens.space.sm,
      borderRadius: tokens.radius.control,
    },
    hovered: { backgroundColor: tokens.color.sunken },
    pressed: { opacity: tokens.pressedOpacity },
    box: {
      width: tokens.checkboxSize,
      height: tokens.checkboxSize,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: tokens.color.outline,
      borderRadius: tokens.space.sm,
      backgroundColor: tokens.color.surface,
    },
    boxChecked: { borderColor: tokens.color.primary, backgroundColor: tokens.color.primary },
    icon: { width: tokens.iconSizeSmall },
    check: { color: tokens.color.onPrimary },
    text: { ...tokens.type.body, color: tokens.color.ink, flexShrink: 1, textAlign: 'auto' },
  });
