import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';
import { useLayout } from './layout';

export function SecondaryButton({
  label,
  accessibilityLabel,
  onPress,
  icon,
  iconDirectional = false,
  tone = 'normal',
  disabled = false,
  testID,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  icon?: ComponentProps<typeof Icon>['name'];
  iconDirectional?: boolean;
  tone?: 'normal' | 'destructive' | 'onDark' | 'onDarkFilled';
  disabled?: boolean;
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const { medium } = useLayout();
  const look = styles[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed, hovered }: Interaction) => [
        styles.button,
        look,
        medium && styles.fitContent,
        tone.startsWith('onDark') && styles.onDarkSize,
        hovered && styles[`${tone}Hovered`],
        pressed && [styles[`${tone}Hovered`], styles.pressed],
        disabled && styles.disabled,
      ]}
    >
      {icon != null && (
        <Icon name={icon} color={styles[`${tone}Label`].color} directional={iconDirectional} />
      )}
      <Text style={[styles.label, styles[`${tone}Label`], disabled && styles.disabledLabel]}>
        {label}
      </Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    button: {
      minHeight: tokens.touchTarget,
      minWidth: tokens.touchTarget,
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.lg,
      paddingVertical: tokens.space.sm,
      borderRadius: tokens.radius.pill,
      borderWidth: 2,
    },
    fitContent: { alignSelf: 'flex-start' },
    onDarkSize: { minHeight: tokens.primaryButtonHeight },
    normal: { backgroundColor: tokens.color.accentSoft, borderColor: tokens.color.accentSoft },
    normalHovered: { borderColor: tokens.color.accent },
    normalLabel: { color: tokens.color.ink },
    destructive: {
      backgroundColor: tokens.color.statusSevereSoft,
      borderColor: tokens.color.statusSevereSoft,
    },
    destructiveHovered: { borderColor: tokens.color.destructive },
    destructiveLabel: { color: tokens.color.destructive },
    onDark: { backgroundColor: tokens.color.rail, borderColor: tokens.color.onRailMuted },
    onDarkHovered: { borderColor: tokens.color.onRail },
    onDarkLabel: { color: tokens.color.onRail },
    onDarkFilled: { backgroundColor: tokens.color.onRail, borderColor: tokens.color.onRail },
    onDarkFilledHovered: { backgroundColor: tokens.color.accentSoft },
    onDarkFilledLabel: { color: tokens.color.ink },
    disabled: { backgroundColor: tokens.color.surface, borderColor: tokens.color.divider },
    disabledLabel: { color: tokens.color.inkMuted },
    pressed: { transform: [{ scale: 0.98 }] },
    label: { ...tokens.type.button, textAlign: 'center', flexShrink: 1 },
  });
