import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';

const openEmergency = () => router.push('/emergency');

// The persistent emergency button (heartbp-ui-design): same place and look on every screen.
export function EmergencyBar({ onPress = openEmergency }: { onPress?: () => void }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t('emergencyBar.hint')}
      onPress={onPress}
      testID="emergency-bar"
      style={({ pressed }) => [styles.bar, pressed && styles.pressed]}
    >
      <Icon name="warning" color={styles.label.color} />
      <Text style={styles.label}>{t('emergencyBar.label')}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    bar: {
      minHeight: tokens.touchTarget,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.sm,
      backgroundColor: tokens.color.emergency,
    },
    pressed: { opacity: tokens.pressedOpacity },
    label: { ...tokens.type.button, color: tokens.color.onStatusSevere, textAlign: 'center' },
  });
