import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

const openEmergency = () => router.push('/emergency');

// The persistent emergency button (heartbp-ui-design): same place and look on every screen.
export function EmergencyBar({
  onPress = openEmergency,
  placement = 'bar',
}: {
  onPress?: () => void;
  placement?: 'bar' | 'sideNav';
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t('emergencyBar.hint')}
      onPress={onPress}
      testID="emergency-bar"
      style={({ pressed, hovered }: Interaction) => [
        styles.bar,
        placement === 'sideNav' && styles.sideNav,
        (hovered || pressed) && styles.active,
      ]}
    >
      <Icon name="warning" color={styles.label.color} />
      <Text style={styles.label}>{t('emergencyBar.label')}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    bar: {
      minHeight: tokens.primaryButtonHeight,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.sm,
      backgroundColor: tokens.color.emergency,
    },
    sideNav: { minHeight: tokens.emergencyButtonHeight, borderRadius: tokens.radius.pill },
    active: { backgroundColor: tokens.color.emergencyPressed },
    label: { ...tokens.type.button, color: tokens.color.onStatusSevere, textAlign: 'center' },
  });
