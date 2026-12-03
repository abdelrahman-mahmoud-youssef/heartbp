import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

export function Card({
  children,
  tone = 'plain',
  role,
  style,
  testID,
}: {
  children: ReactNode;
  tone?: 'plain' | 'hero';
  role?: 'tabpanel';
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View role={role} style={[styles.card, tone === 'hero' && styles.hero, style]} testID={testID}>
      {children}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    card: {
      gap: tokens.space.md,
      padding: tokens.space.lg,
      borderRadius: tokens.radius.card,
      backgroundColor: tokens.color.surface,
      overflow: 'hidden',
      ...tokens.elevation.raised,
    },
    hero: { backgroundColor: tokens.color.primary },
  });
