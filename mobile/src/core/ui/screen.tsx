import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { EmergencyBar } from './emergency-bar';

export function Screen({
  children,
  testID,
  emergencyAction,
}: {
  children: ReactNode;
  testID?: string;
  emergencyAction?: () => void;
}) {
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const { width } = useWindowDimensions();

  return (
    <SafeAreaView style={styles.safeArea} testID={testID}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.column, width >= tokens.breakpoint.medium && styles.columnCapped]}>
          {children}
        </View>
      </ScrollView>
      <EmergencyBar onPress={emergencyAction} />
    </SafeAreaView>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: tokens.color.paper },
    scroll: { flexGrow: 1, paddingHorizontal: tokens.space.md, paddingVertical: tokens.space.xl },
    column: { gap: tokens.space.md },
    columnCapped: {
      width: '100%',
      maxWidth: tokens.breakpoint.contentMaxWidth,
      alignSelf: 'center',
    },
  });
