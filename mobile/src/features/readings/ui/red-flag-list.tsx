import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { clinicalDefaults } from '../domain/clinical-data';
import { useAudit } from './use-readings';

// Any red flag goes straight to the emergency screen: no confirmation, no waiting for sync (§4).
export function RedFlagList({ readingId }: { readingId: string | null }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const audit = useAudit();
  const symptom = () => {
    try {
      audit('emergency_started', readingId);
    } catch {
      // Reaching the call matters more than its audit row.
    }
    router.push({
      pathname: '/emergency',
      params: readingId == null ? {} : { reading: readingId },
    });
  };

  return (
    <View style={styles.section} testID="red-flags">
      <Text accessibilityRole="header" style={styles.heading}>
        {t('clinical.crisis.question')}
      </Text>
      {clinicalDefaults.redFlags.map((flag) => (
        <Pressable
          key={flag}
          accessibilityRole="button"
          accessibilityHint={t('clinical.crisis.symptomHint')}
          onPress={symptom}
          testID={`symptom-${flag}`}
          style={({ pressed }) => [styles.symptom, pressed && styles.pressed]}
        >
          <Text style={styles.symptomText}>
            {t(`clinical.symptom.${flag}` as 'clinical.symptom.chest_pain')}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    section: { gap: tokens.space.sm },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    symptom: {
      minHeight: tokens.primaryButtonHeight,
      justifyContent: 'center',
      paddingHorizontal: tokens.space.md,
      borderWidth: 2,
      borderColor: tokens.color.statusSevere,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
    },
    symptomText: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    pressed: { opacity: tokens.pressedOpacity },
  });
