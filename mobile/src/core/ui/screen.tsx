import { useRef, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { AssistantOrEmergency } from './assistant-or-emergency';
import { useAssistantShortcut } from './assistant-shortcut';
import { EmergencyBar } from './emergency-bar';
import { useInSideNav, useLayout } from './layout';

export function Screen({
  children,
  testID,
  emergencyAction,
  size = 'regular',
  sheet = false,
  header,
  footer,
}: {
  children: ReactNode;
  testID?: string;
  emergencyAction?: () => void;
  size?: 'regular' | 'full';
  sheet?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  const { medium, wide } = useLayout();
  const inSideNav = useInSideNav();
  const floating = Platform.OS === 'web';
  const { i18n } = useTranslation();
  const assistant = useAssistantShortcut();
  const scroll = useRef<ScrollViewInstance>(null);
  const followEnd = () => scroll.current?.scrollToEnd({ animated: true });

  return (
    <SafeAreaView style={styles.safeArea} testID={testID}>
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
            floating && (footer != null ? styles.clearFooter : styles.clearFloating),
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
        {footer != null && (
          <View
            style={[
              styles.footer,
              floating &&
                (medium
                  ? styles.footerClearOfFloating
                  : i18n.dir() === 'rtl'
                    ? styles.footerBesideFloatingLeft
                    : styles.footerBesideFloatingRight),
            ]}
          >
            <View style={[styles.footerColumn, medium && styles.columnCapped]}>{footer}</View>
          </View>
        )}
      </KeyboardAvoidingView>
      {(floating || !inSideNav) &&
        (assistant ? <AssistantOrEmergency /> : <EmergencyBar onPress={emergencyAction} />)}
    </SafeAreaView>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: tokens.color.paper },
    fill: { flex: 1 },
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
    clearFloating: { paddingBottom: tokens.emergencyButtonHeight + tokens.space.xxxl * 2 },
    clearFooter: { paddingBottom: tokens.space.xxl },
    footer: {
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.sm,
      borderTopWidth: 1,
      borderTopColor: tokens.color.divider,
      backgroundColor: tokens.color.paper,
    },
    // The web emergency button is placed with left and right, since react-native-web does not mirror end.
    footerBesideFloatingLeft: { paddingLeft: tokens.emergencyButtonHeight + tokens.space.lg },
    footerBesideFloatingRight: { paddingRight: tokens.emergencyButtonHeight + tokens.space.lg },
    footerClearOfFloating: { paddingHorizontal: tokens.emergencyButtonHeight + tokens.space.lg },
    footerColumn: { gap: tokens.space.xs },
    header: { paddingHorizontal: tokens.space.md, paddingTop: tokens.space.md },
  });
