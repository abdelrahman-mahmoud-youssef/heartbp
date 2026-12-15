import { router, usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';
import { destinations, isActive } from './destinations';

// Five labels must share one row; at 200% text "Medications" and "الرئيسية" cannot wrap, so they shrink.
const minimumLabelScale = 0.5;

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
              <Icon name={focused ? destination.activeIcon : destination.icon} color={color} />
            </View>
            <Text
              adjustsFontSizeToFit
              minimumFontScale={minimumLabelScale}
              numberOfLines={1}
              style={[styles.label, { color }, focused && styles.labelFocused]}
            >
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
      flex: 1,
      minWidth: 0,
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
    label: { ...tokens.type.label, alignSelf: 'stretch', textAlign: 'center' },
    labelFocused: { fontFamily: tokens.type.button.fontFamily },
  });
