import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { I18nManager, StyleSheet, View } from 'react-native';

import { useTokens } from '@/core/theme/theme-provider';

type Props = {
  name: ComponentProps<typeof Ionicons>['name'];
  color: ComponentProps<typeof Ionicons>['color'];
  directional?: boolean;
};

// Decorative: every icon sits next to a visible text label, which carries the meaning.
export function Icon({ name, color, directional = false }: Props) {
  const tokens = useTokens();
  return (
    <View
      style={directional && I18nManager.isRTL ? styles.mirrored : undefined}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`icon-${name}`}
    >
      <Ionicons name={name} size={tokens.iconSize} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({ mirrored: { transform: [{ scaleX: -1 }] } });
