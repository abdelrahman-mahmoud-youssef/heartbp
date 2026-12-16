import { useRef, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { BackButton } from './back-button';
import { EmergencyBar } from './emergency-bar';
import { useInSideNav, useLayout } from './layout';
import { Logo } from './logo';

export function Screen({
  children,
  testID,
  back = false,
  emergencyAction,
  size = 'regular',
  sheet = false,
  header,
  footer,
  floatingAction,
}: {
  children: ReactNode;
  testID?: string;
  back?: boolean;
  emergencyAction?: () => void;
  size?: 'regular' | 'full';
  sheet?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
  floatingAction?: ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  const { medium, wide } = useLayout();
  const inSideNav = useInSideNav();
  const scroll = useRef<ScrollViewInstance>(null);
  const followEnd = () => scroll.current?.scrollToEnd({ animated: true });

  return (
    <SafeAreaView style={styles.safeArea} testID={testID}>
      <View style={[styles.topBar, wide && styles.topBarWide]}>
        <View
          style={[
            styles.topBarRow,
            medium && styles.columnCapped,
            wide && size === 'full' && styles.columnFull,
          ]}
        >
          {back ? <BackButton /> : inSideNav ? <View /> : <Logo />}
          <EmergencyBar onPress={emergencyAction} />
        </View>
      </View>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={footer != null && Platform.OS !== 'web' ? 'padding' : undefined}
      >
        {header != null && (
          <View style={styles.header}>
            <View style={[styles.footerColumn, medium && styles.columnCapped]}>{header}</View>
          </View>
        )}
        <ScrollView
          ref={scroll}
          onContentSizeChange={footer != null ? followEnd : undefined}
          contentContainerStyle={[
            styles.scroll,
            wide && styles.scrollWide,
            floatingAction != null && styles.scrollAboveFloating,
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
        {floatingAction != null && <View style={styles.floating}>{floatingAction}</View>}
        {footer != null && (
          <View style={styles.footer}>
            <View style={[styles.footerColumn, medium && styles.columnCapped]}>{footer}</View>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: tokens.color.paper },
    fill: { flex: 1 },
    topBar: { paddingHorizontal: tokens.space.md, paddingTop: tokens.space.sm },
    topBarRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: tokens.space.sm,
    },
    topBarWide: { paddingHorizontal: tokens.space.xxl, paddingTop: tokens.space.lg },
    scroll: { flexGrow: 1, paddingHorizontal: tokens.space.md, paddingVertical: tokens.space.lg },
    scrollWide: { paddingHorizontal: tokens.space.xxl, paddingVertical: tokens.space.xxl },
    scrollAboveFloating: { paddingBottom: tokens.primaryButtonHeight + tokens.space.xxl },
    floating: {
      position: 'absolute',
      bottom: tokens.space.md,
      end: tokens.space.md,
      start: tokens.space.md,
      alignItems: 'flex-end',
      pointerEvents: 'box-none',
    },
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
    footer: {
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.sm,
      borderTopWidth: 1,
      borderTopColor: tokens.color.divider,
      backgroundColor: tokens.color.paper,
    },
    footerColumn: { gap: tokens.space.xs },
    header: { paddingHorizontal: tokens.space.md, paddingTop: tokens.space.md },
  });
