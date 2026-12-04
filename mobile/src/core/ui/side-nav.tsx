import { router, usePathname } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { BottomNav } from './bottom-nav';
import { destinations, isActive } from './destinations';
import { EmergencyBar } from './emergency-bar';
import { Icon } from './icon';
import type { Interaction } from './interaction';
import { SideNavContext, useLayout } from './layout';
import { Logo } from './logo';

// Wide screens get the side navigation; on the web, narrow screens get the bottom bar on every page,
// not only on the tab screens.
export function SideNavShell({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  const { wide } = useLayout();
  if (!enabled) return <>{children}</>;
  if (!wide) {
    if (Platform.OS !== 'web') return <>{children}</>;
    return (
      <View style={styles.column}>
        <View style={styles.content}>{children}</View>
        <BottomNav />
      </View>
    );
  }
  return (
    <View style={styles.shell}>
      <SideNav />
      <View style={styles.content}>
        <SideNavContext.Provider value>{children}</SideNavContext.Provider>
      </View>
    </View>
  );
}

function SideNav() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const pathname = usePathname();
  return (
    <View role="navigation" aria-label={t('nav.label')} style={styles.nav} testID="side-nav">
      <View style={styles.brand}>
        <Logo tone="dark" />
      </View>
      <View style={styles.items}>
        {destinations.map(({ key, href, icon }) => {
          const active = isActive(key, pathname);
          return (
            <Pressable
              key={key}
              accessibilityRole="link"
              accessibilityState={{ selected: active }}
              aria-current={active ? 'page' : undefined}
              onPress={() => router.navigate(href)}
              testID={`nav-${key}`}
              style={({ pressed, hovered }: Interaction) => [
                styles.item,
                hovered && !active && styles.itemHovered,
                active && styles.itemActive,
                pressed && styles.pressed,
              ]}
            >
              <Icon name={icon} color={active ? tokens.color.ink : tokens.color.onRailMuted} />
              <Text style={[styles.itemText, active && styles.itemTextActive]}>
                {t(`tabs.${key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.spacer} />
      {Platform.OS !== 'web' && <EmergencyBar placement="sideNav" />}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    shell: { flex: 1, flexDirection: 'row', backgroundColor: tokens.color.paper },
    column: { flex: 1, backgroundColor: tokens.color.paper },
    content: { flex: 1, minWidth: 0 },
    nav: {
      width: tokens.railWidth,
      gap: tokens.space.lg,
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.xl,
      backgroundColor: tokens.color.rail,
    },
    brand: { paddingHorizontal: tokens.space.md },
    items: { gap: tokens.space.xs },
    item: {
      minHeight: tokens.primaryButtonHeight,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.md,
      paddingHorizontal: tokens.space.md,
      borderRadius: tokens.radius.pill,
    },
    itemHovered: { backgroundColor: tokens.color.primaryPressed },
    itemActive: { backgroundColor: tokens.color.onRail },
    pressed: { opacity: tokens.pressedOpacity },
    itemText: { ...tokens.type.bodyLarge, color: tokens.color.onRailMuted },
    itemTextActive: { ...tokens.type.button, color: tokens.color.ink },
    spacer: { flex: 1 },
  });
