import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { isolateLtr } from '@/core/i18n/isolate';
import { errorMessage, type ErrorMessage } from '@/core/network/error-messages';
import { useSession } from '@/core/providers';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { ErrorNotice } from '@/core/ui/error-notice';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { TextField } from '@/core/ui/text-field';

import { CODE_LENGTH, validateCode } from '../domain/sign-in-input';
import { useAccountApi } from './use-account';

export function CodeScreen() {
  const params = useLocalSearchParams<{ phone: string; region: string; resendAfter: string }>();
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const api = useAccountApi();
  const { signIn } = useSession();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string>();
  const [failure, setFailure] = useState<ErrorMessage>();
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() => Number(params.resendAfter) || 0);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const confirm = async () => {
    if (busy) return;
    const result = validateCode(code);
    if (!result.ok) {
      setCodeError(t('signIn.codeInvalid'));
      return;
    }
    setCodeError(undefined);
    setFailure(undefined);
    setBusy(true);
    try {
      await signIn(await api.verifyCode(params.phone, params.region, result.code));
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(false);
    }
  };

  const resend = async () => {
    if (busy) return;
    setFailure(undefined);
    setResent(false);
    setBusy(true);
    try {
      const { resendAfterSeconds } = await api.requestCode(params.phone, params.region);
      setSecondsLeft(resendAfterSeconds);
      setResent(true);
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="code-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('signIn.codeTitle')}
      </Text>
      <Text style={styles.body}>{t('signIn.codeIntro', { phone: isolateLtr(params.phone) })}</Text>

      <TextField
        label={t('signIn.codeLabel')}
        error={codeError}
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={CODE_LENGTH}
        returnKeyType="done"
        onSubmitEditing={() => void confirm()}
        ltr
      />

      {failure != null && <ErrorNotice message={failure} />}
      {resent && failure == null && (
        <Text accessibilityLiveRegion="polite" style={styles.body}>
          {t('signIn.codeResent')}
        </Text>
      )}

      <PrimaryButton
        label={t('signIn.confirm')}
        onPress={() => void confirm()}
        testID="confirm-code"
      />
      <SecondaryButton
        label={secondsLeft > 0 ? t('signIn.resendIn', { count: secondsLeft }) : t('signIn.resend')}
        disabled={secondsLeft > 0}
        onPress={() => void resend()}
        testID="resend-code"
      />
      <SecondaryButton label={t('signIn.changeNumber')} onPress={() => router.back()} />
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
