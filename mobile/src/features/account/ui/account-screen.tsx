import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text } from 'react-native';

import { errorMessage, type ErrorMessage } from '@/core/network/error-messages';
import { useDevice } from '@/core/providers';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { ErrorNotice } from '@/core/ui/error-notice';
import { ListRow } from '@/core/ui/list-row';
import { PageHeader } from '@/core/ui/page-header';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { AssistantSettingsCard } from '@/features/assistant/ui/assistant-settings-card';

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
        <PageHeader title={t('account.deleteTitle')} />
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
      <PageHeader title={t('account.title')} />
      <Card style={styles.group}>
        <ListRow
          title={t('account.emergencyContacts')}
          icon="people-outline"
          onPress={() => router.push('/emergency-contacts')}
          testID="open-emergency-contacts"
        />
        <ListRow
          title={t('account.emergencyNumber')}
          icon="call-outline"
          onPress={() => router.push('/emergency-number')}
          testID="open-emergency-number"
        />
      </Card>
      <Card style={styles.group}>
        <ListRow
          title={t('link.open')}
          icon="link-outline"
          onPress={() => router.push('/link-device')}
          testID="open-link-device"
        />
        <ListRow
          title={t('link.devicesOpen')}
          icon="phone-portrait-outline"
          onPress={() => router.push('/devices')}
          testID="open-devices"
        />
        {Platform.OS !== 'web' && (
          <ListRow
            title={t('link.joinOpen')}
            icon="log-in-outline"
            onPress={() => router.push('/join-account')}
            testID="open-join-account"
          />
        )}
      </Card>
      <Card style={styles.group}>
        <ListRow
          title={t('about.open')}
          icon="information-circle-outline"
          onPress={() => router.push('/about')}
          testID="open-about"
        />
        <ListRow
          title={t('about.privacy')}
          icon="shield-checkmark-outline"
          onPress={() => router.push('/privacy')}
          testID="open-privacy"
        />
      </Card>
      <AssistantSettingsCard />
      <Card>
        <Text style={styles.label}>{t('language.label')}</Text>
        <LanguageSwitch />
      </Card>
      <Card>
        {Platform.OS === 'web' && (
          <>
            <Text style={styles.body}>{t('link.unlinkBrowserHint')}</Text>
            <SecondaryButton
              label={t('link.unlinkBrowser')}
              icon="log-out-outline"
              onPress={() => void resetDevice()}
              testID="unlink-browser"
            />
          </>
        )}
        <SecondaryButton
          label={t('account.deleteData')}
          icon="trash-outline"
          tone="destructive"
          onPress={() => setConfirming(true)}
        />
      </Card>
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    body: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
    label: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'auto' },
    group: { gap: 0, paddingVertical: tokens.space.sm },
  });
