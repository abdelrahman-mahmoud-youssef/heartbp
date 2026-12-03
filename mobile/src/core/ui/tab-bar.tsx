import { router, type Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';
import { destinations } from './side-nav';

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const byRoute = Object.fromEntries(
  destinations.map((d) => [d.key === 'today' ? 'index' : d.key, d]),
);

// Each tab is as wide as its label, so five whole labels at 16 fit a 360-wide phone; Settings
// opens from each tab's header instead.
export function TabBar({ state }: BottomTabBarProps) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const { bottom } = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { paddingBottom: bottom + tokens.space.sm }]}
    >
      {state.routes.map((route, index) => {
        const destination = byRoute[route.name];
        if (destination == null || destination.key === 'settings') return null;
        const focused = state.index === index;
        const color = focused ? tokens.color.ink : tokens.color.inkMuted;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            onPress={() => {
              if (!focused) router.navigate(destination.href);
            }}
            testID={`tab-${destination.key}`}
            style={({ pressed, hovered }: Interaction) => [
              styles.item,
              (hovered || pressed) && !focused && styles.itemActive,
            ]}
          >
            <View style={[styles.icon, focused && styles.iconFocused]}>
              <Icon name={destination.icon} color={color} />
            </View>
            <Text style={[styles.label, { color }, focused && styles.labelFocused]}>
              {t(`tabs.${destination.key}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      paddingTop: tokens.space.sm,
      paddingHorizontal: tokens.space.xs,
      backgroundColor: tokens.color.surface,
      borderTopWidth: 1,
      borderTopColor: tokens.color.divider,
    },
    item: {
      flexGrow: 1,
      flexBasis: 'auto',
      minHeight: tokens.touchTarget,
      alignItems: 'center',
      gap: tokens.space.xs,
      paddingVertical: tokens.space.xs,
      borderRadius: tokens.radius.control,
    },
    itemActive: { backgroundColor: tokens.color.sunken },
    icon: {
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.xs,
      borderRadius: tokens.radius.pill,
    },
    iconFocused: { backgroundColor: tokens.color.accentSoft },
    label: { ...tokens.type.label, textAlign: 'center' },
    labelFocused: { fontFamily: tokens.type.button.fontFamily },
  });
