import { router, usePathname, type Href } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { EmergencyBar } from './emergency-bar';
import { Icon } from './icon';
import type { Interaction } from './interaction';
import { SideNavContext, useLayout } from './layout';

type Destination = {
  key: 'today' | 'readings' | 'medications' | 'history' | 'hospitals' | 'settings';
  href: Href;
  icon: ComponentProps<typeof Icon>['name'];
};

export const destinations: readonly Destination[] = [
  { key: 'today', href: '/', icon: 'today-outline' },
  { key: 'readings', href: '/readings', icon: 'pulse-outline' },
  { key: 'medications', href: '/medications', icon: 'medkit-outline' },
  { key: 'history', href: '/history', icon: 'time-outline' },
  { key: 'hospitals', href: '/hospitals', icon: 'medical-outline' },
  { key: 'settings', href: '/settings', icon: 'settings-outline' },
];

const sections: Record<Destination['key'], readonly string[]> = {
  today: ['/', '/symptoms'],
  readings: ['/readings', '/reading', '/targets'],
  medications: ['/medications', '/medication', '/reminders'],
  history: ['/history', '/report'],
  hospitals: ['/hospitals'],
  settings: ['/settings', '/devices', '/link-device', '/emergency-contacts', '/emergency-number'],
};

function isActive(key: Destination['key'], pathname: string): boolean {
  return sections[key].some((path) =>
    path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`),
  );
}

export function SideNavShell({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  const { wide } = useLayout();
  if (!enabled || !wide) return <>{children}</>;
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
        <Icon name="heart-outline" color={tokens.color.accent} />
        <Text style={styles.brandText}>{t('nav.brand')}</Text>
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
    content: { flex: 1, minWidth: 0 },
    nav: {
      width: tokens.railWidth,
      gap: tokens.space.lg,
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.xl,
      backgroundColor: tokens.color.rail,
    },
    brand: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.md,
    },
    brandText: { ...tokens.type.heading, color: tokens.color.onRail },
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
