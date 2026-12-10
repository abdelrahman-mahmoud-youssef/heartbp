import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Card } from './card';

export function SettingsGroup({
  title,
  children,
  testID,
}: {
  title: string;
  children: ReactNode;
  testID?: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.group} testID={testID}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Card style={styles.card}>{children}</Card>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    group: { gap: tokens.space.sm },
    title: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    card: { gap: 0, paddingVertical: tokens.space.sm },
  });
