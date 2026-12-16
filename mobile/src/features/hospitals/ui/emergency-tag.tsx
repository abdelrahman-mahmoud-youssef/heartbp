import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Icon } from '@/core/ui/icon';

export function EmergencyTag() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.tag}>
      <Icon name="ambulance" color={tokens.color.ink} size={tokens.iconSizeSmall} />
      <Text style={styles.text}>{t('clinical.hospitals.emergencyListed')}</Text>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    tag: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: tokens.space.xs,
      paddingVertical: tokens.space.xs,
      paddingHorizontal: tokens.space.sm,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.sunken,
    },
    text: { ...tokens.type.label, color: tokens.color.ink, flexShrink: 1, textAlign: 'auto' },
  });
