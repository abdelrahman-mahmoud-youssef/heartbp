import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

export function QuickActionGrid({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return <View style={styles.grid}>{children}</View>;
}

export function QuickActionTile({
  label,
  icon,
  onPress,
  testID,
}: {
  label: string;
  icon: ComponentProps<typeof Icon>['name'];
  onPress: () => void;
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
        styles.tile,
        hovered && styles.hovered,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.badge}>
        <Icon name={icon} color={styles.label.color} />
      </View>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.md },
    tile: {
      flexGrow: 1,
      flexBasis: '40%',
      minWidth: tokens.touchTarget * 2,
      minHeight: tokens.touchTarget * 2,
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      padding: tokens.space.md,
      borderRadius: tokens.radius.card,
      backgroundColor: tokens.color.surface,
      ...tokens.elevation.raised,
    },
    hovered: { backgroundColor: tokens.color.sunken },
    pressed: { opacity: tokens.pressedOpacity, transform: [{ scale: 0.98 }] },
    badge: {
      width: tokens.touchTarget,
      height: tokens.touchTarget,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.accentSoft,
    },
    label: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'center' },
  });
