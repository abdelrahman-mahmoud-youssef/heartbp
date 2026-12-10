import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.header}>
      <View style={styles.top}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      </View>
      {subtitle != null && <Text style={styles.subtitle}>{subtitle}</Text>}
      {children}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    header: { gap: tokens.space.sm },
    top: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: tokens.space.sm,
    },
    title: { ...tokens.type.title, color: tokens.color.ink, flexShrink: 1, textAlign: 'auto' },
    subtitle: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
