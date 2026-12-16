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
import { SettingsGroup } from '@/core/ui/settings-group';
import { AssistantSettingsCard } from '@/features/assistant/ui/assistant-settings-card';

import { LanguageSwitch } from './language-switch';
import { useDeleteData } from './use-account';

export function MoreScreen() {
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
    <Screen testID="more-screen">
      <PageHeader title={t('more.title')} />
      <SettingsGroup title={t('more.healthTools')}>
        <ListRow
          title={t('home.tiles.hospitals')}
          icon="hospital-building"
          onPress={() => router.push('/hospitals')}
          testID="open-hospitals"
        />
        <ListRow
          title={t('breathing.title')}
          icon="meditation"
          onPress={() => router.push('/breathing')}
          testID="open-breathing-row"
        />
        <ListRow
          title={t('home.tiles.symptoms')}
          icon="stethoscope"
          onPress={() => router.push('/symptoms')}
          testID="open-symptoms-row"
        />
        <ListRow
          title={t('report.open')}
          icon="file-document-outline"
          onPress={() => router.push('/report')}
          testID="open-report-row"
        />
      </SettingsGroup>
      <SettingsGroup title={t('more.emergency')}>
        <ListRow
          title={t('account.emergencyContacts')}
          icon="account-multiple-outline"
          onPress={() => router.push('/emergency-contacts')}
          testID="open-emergency-contacts"
        />
        <ListRow
          title={t('account.emergencyNumber')}
          icon="phone-outline"
          onPress={() => router.push('/emergency-number')}
          testID="open-emergency-number"
        />
      </SettingsGroup>
      <SettingsGroup title={t('more.reminders')}>
        <ListRow
          title={t('more.remindersRow')}
          icon="bell-outline"
          onPress={() => router.push('/reminder-settings')}
          testID="open-reminder-settings"
        />
      </SettingsGroup>
      <SettingsGroup title={t('more.linked')}>
        <ListRow
          title={t('link.open')}
          icon="link-variant"
          onPress={() => router.push('/link-device')}
          testID="open-link-device"
        />
        <ListRow
          title={t('link.devicesOpen')}
          icon="cellphone"
          onPress={() => router.push('/devices')}
          testID="open-devices"
        />
        {Platform.OS !== 'web' && (
          <ListRow
            title={t('link.joinOpen')}
            icon="login"
            onPress={() => router.push('/join-account')}
            testID="open-join-account"
          />
        )}
      </SettingsGroup>
      <AssistantSettingsCard />
      <SettingsGroup title={t('language.label')}>
        <Card style={styles.inner}>
          <LanguageSwitch />
        </Card>
      </SettingsGroup>
      <SettingsGroup title={t('more.settings')}>
        <ListRow
          title={t('about.open')}
          icon="information-outline"
          onPress={() => router.push('/about')}
          testID="open-about"
        />
        <ListRow
          title={t('about.privacy')}
          icon="shield-check-outline"
          onPress={() => router.push('/privacy')}
          testID="open-privacy"
        />
      </SettingsGroup>
      <SettingsGroup title={t('more.yourData')}>
        {Platform.OS === 'web' && (
          <>
            <Text style={styles.body}>{t('link.unlinkBrowserHint')}</Text>
            <SecondaryButton
              label={t('link.unlinkBrowser')}
              icon="logout"
              onPress={() => void resetDevice()}
              testID="unlink-browser"
            />
          </>
        )}
        <SecondaryButton
          label={t('account.deleteData')}
          icon="trash-can-outline"
          tone="destructive"
          onPress={() => setConfirming(true)}
          testID="delete-data"
        />
      </SettingsGroup>
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    body: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
    inner: { gap: 0, padding: 0, elevation: 0, shadowOpacity: 0 },
  });
