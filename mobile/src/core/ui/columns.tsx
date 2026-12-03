import { Children, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { useLayout } from './layout';

export function Columns({
  children,
  spans,
  from = 'medium',
}: {
  children: ReactNode;
  spans: readonly number[];
  from?: 'medium' | 'wide';
}) {
  const styles = useThemedStyles(makeStyles);
  const layout = useLayout();
  if (!layout[from]) return <>{children}</>;
  return (
    <View style={styles.row}>
      {Children.toArray(children).map((child, index) => (
        <View key={index} style={[styles.column, { flexGrow: spans[index] }]}>
          {child}
        </View>
      ))}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'stretch', gap: tokens.space.lg },
    column: { flexBasis: 0, minWidth: 0, gap: tokens.space.lg },
  });
