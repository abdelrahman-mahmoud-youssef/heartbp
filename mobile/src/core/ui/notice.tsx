import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';

const looks = {
  info: { icon: 'information-circle-outline', color: 'ink', background: 'sunken' },
  warning: { icon: 'alert-circle-outline', color: 'statusAbove', background: 'statusAboveSoft' },
  error: { icon: 'close-circle-outline', color: 'destructive', background: 'statusSevereSoft' },
} as const;

export function Notice({
  text,
  tone = 'info',
  live = false,
  children,
  testID,
}: {
  text: string;
  tone?: keyof typeof looks;
  live?: boolean;
  children?: ReactNode;
  testID?: string;
}) {
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const look = looks[tone];
  return (
    <View
      accessibilityLiveRegion={live ? 'polite' : undefined}
      style={[styles.notice, { backgroundColor: tokens.color[look.background] }]}
      testID={testID}
    >
      <View style={styles.row}>
        <Icon name={look.icon} color={tokens.color[look.color]} />
        <Text style={styles.text}>{text}</Text>
      </View>
      {children}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    notice: { gap: tokens.space.md, padding: tokens.space.md, borderRadius: tokens.radius.control },
    row: { flexDirection: 'row', alignItems: 'flex-start', gap: tokens.space.sm },
    text: { ...tokens.type.body, color: tokens.color.ink, flex: 1, textAlign: 'auto' },
  });
