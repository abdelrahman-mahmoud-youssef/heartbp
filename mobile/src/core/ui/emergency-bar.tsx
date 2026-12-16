import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';
import type { Interaction } from './interaction';

const openEmergency = () => router.push('/emergency');

export function EmergencyBar({ onPress = openEmergency }: { onPress?: () => void }) {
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
        (hovered || pressed) && styles.active,
      ]}
    >
      <Icon name="phone" color={styles.label.color} />
      <Text style={styles.label}>{t('emergencyBar.label')}</Text>
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    bar: {
      minHeight: tokens.touchTarget,
      maxWidth: '100%',
      flexShrink: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.lg,
      paddingVertical: tokens.space.xs,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.emergency,
    },
    active: { backgroundColor: tokens.color.emergencyPressed },
    label: {
      ...tokens.type.button,
      color: tokens.color.onStatusSevere,
      textAlign: 'center',
      flexShrink: 1,
    },
  });
