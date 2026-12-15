import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { RedFlagList } from './red-flag-list';

// Offered from Today and from the reading form. "None of these" never says the patient is fine (§4).
export function SymptomCheckScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <Screen back testID="symptom-check-screen" sheet>
      <RedFlagList readingId={null} />
      <Text style={styles.body}>{t('clinical.symptoms.noneNote')}</Text>
      <SecondaryButton
        label={t('clinical.crisis.none')}
        onPress={() => router.back()}
        testID="no-symptoms"
      />
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
  });
