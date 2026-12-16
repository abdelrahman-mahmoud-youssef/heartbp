import { Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

// The emergency screen's call button: at least 72 high, one emergency red (heartbp-ui-design).
export function EmergencyCallButton({
  label,
  hint,
  onPress,
  testID,
}: {
  label: string;
  hint?: string;
  onPress: () => void;
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      testID={testID}
      style={({ pressed, hovered }: Interaction) => [
        styles.button,
        (hovered || pressed) && styles.pressed,
      ]}
    >
      <Icon name="phone" color={styles.label.color} />
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    button: {
      minHeight: tokens.emergencyButtonHeight,
      minWidth: tokens.touchTarget,
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.lg,
      paddingVertical: tokens.space.sm,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.emergency,
    },
    pressed: { backgroundColor: tokens.color.emergencyPressed },
    label: {
      ...tokens.type.button,
      color: tokens.color.onStatusSevere,
      textAlign: 'center',
      flexShrink: 1,
    },
  });
