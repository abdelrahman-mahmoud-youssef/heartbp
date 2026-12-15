import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { hasPatientData } from '@/core/db/patient-data';
import { errorMessage, type ErrorMessage } from '@/core/network/error-messages';
import { useDevice, useServices } from '@/core/providers';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { ErrorNotice } from '@/core/ui/error-notice';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { TextField } from '@/core/ui/text-field';

export function JoinAccountScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { database } = useServices();
  const { joinAccount } = useDevice();
  const [hasData] = useState(() => database.status === 'ready' && hasPatientData(database.db));
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ErrorMessage>();

  const join = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    try {
      await joinAccount(code);
      router.replace('/');
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(false);
    }
  };

  return (
    <Screen back testID="join-account-screen" sheet>
      <Text accessibilityRole="header" style={styles.title}>
        {t('link.joinTitle')}
      </Text>
      <Text style={styles.body}>{t('link.joinHint')}</Text>
      {hasData && (
        <Text style={styles.warning} testID="join-warning">
          {t('link.joinWarning')}
        </Text>
      )}
      <TextField
        label={t('link.codeField')}
        hint={t('link.codeFieldHint')}
        value={code}
        onChangeText={setCode}
        autoCapitalize="characters"
        autoCorrect={false}
        ltr
        testID="join-code"
      />
      {failure != null && <ErrorNotice message={failure} />}
      <PrimaryButton
        label={hasData ? t('link.joinReplace') : t('link.join')}
        onPress={() => void join()}
        testID="join-account"
      />
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    warning: {
      ...tokens.type.bodyLarge,
      color: tokens.color.ink,
      textAlign: 'auto',
      padding: tokens.space.md,
      borderWidth: 2,
      borderColor: tokens.color.emergency,
      borderRadius: tokens.radius.control,
    },
  });
