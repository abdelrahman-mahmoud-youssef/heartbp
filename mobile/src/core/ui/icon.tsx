import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { I18nManager, Platform, StyleSheet, View } from 'react-native';

import { useTokens } from '@/core/theme/theme-provider';

type Props = {
  name: ComponentProps<typeof MaterialCommunityIcons>['name'];
  color: ComponentProps<typeof MaterialCommunityIcons>['color'];
  directional?: boolean;
  size?: number;
};

// Decorative: every icon sits next to a visible text label, which carries the meaning.
export function Icon({ name, color, directional = false, size }: Props) {
  const tokens = useTokens();
  const { i18n } = useTranslation();
  const rtl = Platform.OS === 'web' ? i18n.dir() === 'rtl' : I18nManager.isRTL;
  return (
    <View
      style={directional && rtl ? styles.mirrored : undefined}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={`icon-${name}`}
    >
      <MaterialCommunityIcons name={name} size={size ?? tokens.iconSize} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({ mirrored: { transform: [{ scaleX: -1 }] } });
