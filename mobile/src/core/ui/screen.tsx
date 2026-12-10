import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { AssistantButton } from './assistant-button';
import { useAssistantShortcut } from './assistant-shortcut';
import { EmergencyBar } from './emergency-bar';
import { useInSideNav, useLayout } from './layout';

export function Screen({
  children,
  testID,
  emergencyAction,
  size = 'regular',
  sheet = false,
}: {
  children: ReactNode;
  testID?: string;
  emergencyAction?: () => void;
  size?: 'regular' | 'full';
  sheet?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const { medium, wide } = useLayout();
  const inSideNav = useInSideNav();
  const floating = Platform.OS === 'web';
  const assistant = useAssistantShortcut();

  return (
    <SafeAreaView style={styles.safeArea} testID={testID}>
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          wide && styles.scrollWide,
          floating && styles.clearFloating,
        ]}
      >
        <View
          style={[
            styles.column,
            medium && styles.columnCapped,
            wide && size === 'full' && styles.columnFull,
            wide && styles.columnWide,
            medium && sheet && styles.sheet,
          ]}
        >
          {children}
        </View>
      </ScrollView>
      {floating ? (
        <>
          <EmergencyBar onPress={emergencyAction} />
          {assistant && <AssistantButton />}
        </>
      ) : (
        !inSideNav && (
          <View style={styles.bottomRow}>
            <View style={styles.bottomBar}>
              <EmergencyBar onPress={emergencyAction} />
            </View>
            {assistant && <AssistantButton />}
          </View>
        )
      )}
    </SafeAreaView>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: tokens.color.paper },
    scroll: { flexGrow: 1, paddingHorizontal: tokens.space.md, paddingVertical: tokens.space.lg },
    scrollWide: { paddingHorizontal: tokens.space.xxl, paddingVertical: tokens.space.xxl },
    column: { gap: tokens.space.lg },
    columnCapped: {
      width: '100%',
      maxWidth: tokens.breakpoint.contentMaxWidth,
      alignSelf: 'center',
    },
    columnFull: { maxWidth: tokens.breakpoint.wideMaxWidth },
    columnWide: { gap: tokens.space.xl },
    sheet: {
      padding: tokens.space.xl,
      borderRadius: tokens.radius.card,
      backgroundColor: tokens.color.surface,
      ...tokens.elevation.raised,
    },
    bottomRow: { flexDirection: 'row', alignItems: 'stretch' },
    bottomBar: { flexGrow: 1, flexShrink: 1 },
    clearFloating: { paddingBottom: tokens.emergencyButtonHeight + tokens.space.xxxl * 2 },
  });
