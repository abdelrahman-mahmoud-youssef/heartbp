import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useData } from '@/core/data-services';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { readEmergencyNumber } from '../data/emergency-number';

export function useEmergencySetup(): { numberConfirmed: boolean; contactCount: number } {
  const { contacts } = useData();
  const { data } = useLiveQuery(contacts.listQuery());
  const [numberConfirmed, setNumberConfirmed] = useState(() => readEmergencyNumber().confirmed);
  // Today stays mounted under the number screen, so the number is read again on return.
  useFocusEffect(
    useCallback(() => {
      setNumberConfirmed(readEmergencyNumber().confirmed);
    }, []),
  );
  return { numberConfirmed, contactCount: data.length };
}

// Links only: a permission is never asked from here (heartbp-mobile-architecture platform rule 3).
export function SetupPrompts() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { numberConfirmed, contactCount } = useEmergencySetup();
  if (numberConfirmed && contactCount > 0) return null;
  return (
    <Card testID="setup-prompts">
      <Text accessibilityRole="header" style={styles.heading}>
        {t('setup.title')}
      </Text>
      {!numberConfirmed && (
        <SecondaryButton
          label={t('setup.confirmNumber')}
          icon="phone-outline"
          onPress={() => router.push('/emergency-number')}
          testID="setup-number"
        />
      )}
      {contactCount === 0 && (
        <SecondaryButton
          label={t('setup.addContacts')}
          icon="account-multiple-outline"
          onPress={() => router.push('/emergency-contacts')}
          testID="setup-contacts"
        />
      )}
    </Card>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
  });
