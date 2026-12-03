import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

export function ListRow({
  title,
  subtitle,
  leading,
  icon,
  children,
  onPress,
  selected = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: {
  title: string;
  subtitle?: string;
  leading?: ReactNode;
  icon?: ComponentProps<typeof Icon>['name'];
  children?: ReactNode;
  onPress?: () => void;
  selected?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const body = (
    <>
      {leading}
      {icon != null && (
        <View style={styles.icon}>
          <Icon name={icon} color={styles.title.color} />
        </View>
      )}
      <View style={styles.body}>
        <Text style={styles.title}>{title}</Text>
        {subtitle != null && <Text style={styles.subtitle}>{subtitle}</Text>}
        {children}
      </View>
      {onPress != null && <Icon name="chevron-forward" color={styles.subtitle.color} directional />}
    </>
  );
  if (onPress == null) {
    return (
      <View
        accessible={accessibilityLabel != null}
        accessibilityLabel={accessibilityLabel}
        style={styles.row}
        testID={testID}
      >
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ??
        (children == null ? [title, subtitle].filter((x) => x != null).join('. ') : undefined)
      }
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected }}
      onPress={onPress}
      testID={testID}
      style={({ pressed, hovered }: Interaction) => [
        styles.row,
        styles.pressable,
        selected && styles.selected,
        hovered && !selected && styles.hovered,
        pressed && styles.pressed,
      ]}
    >
      {body}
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
      paddingVertical: tokens.space.md,
    },
    pressable: {
      paddingHorizontal: tokens.space.md,
      marginHorizontal: -tokens.space.md,
      borderRadius: tokens.radius.control,
    },
    selected: { backgroundColor: tokens.color.accentSoft },
    hovered: { backgroundColor: tokens.color.sunken },
    pressed: { opacity: tokens.pressedOpacity },
    icon: {
      width: tokens.touchTarget,
      height: tokens.touchTarget,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.accentSoft,
    },
    body: { flex: 1, gap: tokens.space.xs },
    title: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    subtitle: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
