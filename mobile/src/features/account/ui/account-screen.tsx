import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { errorMessage, type ErrorMessage } from '@/core/network/error-messages';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { ErrorNotice } from '@/core/ui/error-notice';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { LanguageSwitch } from './language-switch';
import { useDeleteAccount, useSignOut, useUnsavedChanges } from './use-account';

export function AccountScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const signOut = useSignOut();
  const deleteAccount = useDeleteAccount();
  const unsavedChanges = useUnsavedChanges();
  const [confirming, setConfirming] = useState(false);
  const [unsaved, setUnsaved] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ErrorMessage>();

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setFailure(undefined);
    setBusy(true);
    try {
      await action();
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(false);
    }
  };

  const startSignOut = () =>
    run(async () => {
      const count = await unsavedChanges();
      if (count === 0) return signOut();
      setUnsaved(count);
      setBusy(false);
    });

  if (unsaved > 0) {
    return (
      <Screen testID="unsaved-changes-screen">
        <Text accessibilityRole="header" style={styles.title}>
          {t('account.unsavedTitle')}
        </Text>
        <Text style={styles.body}>{t('account.unsavedBody', { count: unsaved })}</Text>
        {failure != null && <ErrorNotice message={failure} />}
        <SecondaryButton label={t('account.stay')} onPress={() => setUnsaved(0)} />
        <SecondaryButton
          label={t('account.signOutAnyway')}
          tone="destructive"
          disabled={busy}
          onPress={() => void run(signOut)}
          testID="sign-out-anyway"
        />
      </Screen>
    );
  }

  if (confirming) {
    return (
      <Screen testID="delete-account-screen">
        <Text accessibilityRole="header" style={styles.title}>
          {t('account.deleteTitle')}
        </Text>
        <Text style={styles.body}>{t('account.deleteBody')}</Text>
        {failure != null && <ErrorNotice message={failure} />}
        <SecondaryButton
          label={t('account.deleteConfirm')}
          tone="destructive"
          disabled={busy}
          onPress={() => void run(deleteAccount)}
          testID="confirm-delete"
        />
        <SecondaryButton
          label={t('account.deleteKeep')}
          onPress={() => {
            setFailure(undefined);
            setConfirming(false);
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen testID="account-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('account.title')}
      </Text>
      <SecondaryButton
        label={t('account.emergencyContacts')}
        onPress={() => router.push('/emergency-contacts')}
        testID="open-emergency-contacts"
      />
      <SecondaryButton
        label={t('account.emergencyNumber')}
        onPress={() => router.push('/emergency-number')}
        testID="open-emergency-number"
      />
      <LanguageSwitch />
      <Text style={styles.body}>{t('account.signOutHint')}</Text>
      {failure != null && <ErrorNotice message={failure} />}
      <SecondaryButton
        label={t('account.signOut')}
        disabled={busy}
        onPress={() => void startSignOut()}
      />
      <SecondaryButton
        label={t('account.deleteAccount')}
        tone="destructive"
        onPress={() => setConfirming(true)}
      />
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
