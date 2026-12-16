import { StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

const widths = ['100%', '82%', '64%'] as const;

export function Skeleton({ label, testID }: { label: string; testID?: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={styles.box}
      testID={testID}
    >
      {widths.map((width) => (
        <View key={width} style={[styles.bar, { width }]} />
      ))}
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    box: {
      gap: tokens.space.md,
      padding: tokens.space.lg,
      borderRadius: tokens.radius.card,
      backgroundColor: tokens.color.surface,
    },
    bar: {
      minHeight: tokens.space.md,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.sunken,
    },
    label: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
