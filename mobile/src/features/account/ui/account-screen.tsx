import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text } from 'react-native';

import { errorMessage, type ErrorMessage } from '@/core/network/error-messages';
import { useDevice } from '@/core/providers';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { ErrorNotice } from '@/core/ui/error-notice';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { LanguageSwitch } from './language-switch';
import { useDeleteData } from './use-account';

export function AccountScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const deleteData = useDeleteData();
  const { resetDevice } = useDevice();
  const [confirming, setConfirming] = useState(false);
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
          onPress={() => void run(deleteData)}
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
      <SecondaryButton
        label={t('link.open')}
        onPress={() => router.push('/link-device')}
        testID="open-link-device"
      />
      <SecondaryButton
        label={t('link.devicesOpen')}
        onPress={() => router.push('/devices')}
        testID="open-devices"
      />
      {Platform.OS === 'web' ? (
        <>
          <Text style={styles.body}>{t('link.unlinkBrowserHint')}</Text>
          <SecondaryButton
            label={t('link.unlinkBrowser')}
            onPress={() => void resetDevice()}
            testID="unlink-browser"
          />
        </>
      ) : (
        <SecondaryButton
          label={t('link.joinOpen')}
          onPress={() => router.push('/join-account')}
          testID="open-join-account"
        />
      )}
      <LanguageSwitch />
      <SecondaryButton
        label={t('account.deleteData')}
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
