import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

export function QuietButton({
  label,
  onPress,
  icon,
  testID,
}: {
  label: string;
  onPress: () => void;
  icon?: ComponentProps<typeof Icon>['name'];
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed, hovered }: Interaction) => [
        styles.button,
        hovered && styles.hovered,
        pressed && styles.pressed,
      ]}
    >
      {icon != null && <Icon name={icon} color={styles.label.color} />}
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    button: {
      minHeight: tokens.touchTarget,
      minWidth: tokens.touchTarget,
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.md,
      borderRadius: tokens.radius.pill,
    },
    hovered: { backgroundColor: tokens.color.sunken },
    pressed: { backgroundColor: tokens.color.accentSoft },
    label: { ...tokens.type.button, color: tokens.color.ink, textAlign: 'center', flexShrink: 1 },
  });
