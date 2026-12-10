import { router, usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';
import { destinations, isActive } from './destinations';

// Each tab is as wide as its label, so five whole labels at 16 fit a 360-wide phone and larger text
// wraps to a second row; Settings opens from each tab's header instead.
export function BottomNav() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const { bottom } = useSafeAreaInsets();
  const pathname = usePathname();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { paddingBottom: bottom + tokens.space.sm }]}
    >
      {destinations.map((destination) => {
        if (destination.key === 'settings') return null;
        const focused = isActive(destination.key, pathname);
        const color = focused ? tokens.color.ink : tokens.color.inkMuted;
        return (
          <Pressable
            key={destination.key}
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
      flexWrap: 'wrap',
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
