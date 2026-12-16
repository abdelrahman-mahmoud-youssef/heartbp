import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatNumber } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { errorMessage, type ErrorMessage } from '@/core/network/error-messages';
import { useServices } from '@/core/providers';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { ErrorNotice } from '@/core/ui/error-notice';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { Skeleton } from '@/core/ui/skeleton';
import { ltrLayout } from '@/core/i18n/isolate';

import { issueLinkCode } from '../data/account-api';

type State =
  | { status: 'loading' }
  | { status: 'ready'; code: string; expiresAt: number }
  | { status: 'failed'; error: ErrorMessage };

// The phone's clock may be wrong, so the countdown runs from when the code arrived, not from the server's time.
export function LinkCodeScreen() {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { session } = useServices();
  const language = toLanguage(i18n.language);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [now, setNow] = useState(() => Date.now());

  const request = useCallback(
    () =>
      issueLinkCode(session).then(
        ({ code, expiresInSeconds }) =>
          setState({ status: 'ready', code, expiresAt: Date.now() + expiresInSeconds * 1000 }),
        (error: unknown) => setState({ status: 'failed', error: errorMessage(error) }),
      ),
    [session],
  );

  useEffect(() => void request(), [request]);

  const renew = () => {
    setState({ status: 'loading' });
    void request();
  };

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const left =
    state.status === 'ready' ? Math.max(0, Math.ceil((state.expiresAt - now) / 1000)) : 0;
  const countdown = `${formatNumber(Math.floor(left / 60), language)}:${formatNumber(left % 60, language).padStart(2, '0')}`;

  return (
    <Screen back testID="link-code-screen" sheet>
      <Text accessibilityRole="header" style={styles.title}>
        {t('link.codeTitle')}
      </Text>
      <Text style={styles.body}>{t('link.codeHint')}</Text>
      {state.status === 'loading' && <Skeleton label={t('link.codeLoading')} />}
      {state.status === 'failed' && <ErrorNotice message={state.error} />}
      {state.status === 'ready' && left > 0 && (
        <>
          <View style={styles.codeBox}>
            <Text
              accessibilityLabel={t('link.codeSpoken', { code: state.code.split('').join(' ') })}
              style={styles.code}
              testID="link-code"
            >
              {`${state.code.slice(0, 4)} ${state.code.slice(4)}`}
            </Text>
          </View>
          <Text accessibilityLiveRegion="polite" style={styles.body} testID="link-code-expiry">
            {t('link.expiresIn', { time: countdown })}
          </Text>
        </>
      )}
      {state.status === 'ready' && left === 0 && (
        <Text style={styles.body} testID="link-code-expired">
          {t('link.codeExpired')}
        </Text>
      )}
      {state.status !== 'loading' && (
        <PrimaryButton label={t('link.newCode')} onPress={renew} testID="new-link-code" />
      )}
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    codeBox: {
      ...ltrLayout,
      alignItems: 'center',
      paddingVertical: tokens.space.lg,
      borderWidth: 2,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
    },
    code: {
      ...tokens.type.readingNumeral,
      color: tokens.color.ink,
      letterSpacing: tokens.space.xs,
      textAlign: 'center',
    },
  });
