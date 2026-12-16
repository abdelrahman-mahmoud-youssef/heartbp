import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { isolateLtr } from '@/core/i18n/isolate';
import { errorMessage, type ErrorMessage } from '@/core/network/error-messages';
import { useDevice, useServices } from '@/core/providers';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { ErrorNotice } from '@/core/ui/error-notice';
import { Icon } from '@/core/ui/icon';
import { PageHeader } from '@/core/ui/page-header';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { Skeleton } from '@/core/ui/skeleton';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { TextField } from '@/core/ui/text-field';

import {
  approveConnectRequest,
  approveWithSession,
  denyConnectRequest,
  getConnectRequest,
} from '../data/connect-api';

export function ConnectScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { apiClient, session } = useServices();
  const { linked } = useDevice();
  const { request = '' } = useLocalSearchParams<{ request?: string }>();
  const pending = useQuery({
    queryKey: ['connect', request],
    queryFn: () => getConnectRequest(apiClient, request),
    retry: false,
  });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ErrorMessage>();

  const answer = async (send: () => Promise<string>) => {
    if (busy) return;
    setFailure(undefined);
    setBusy(true);
    try {
      await Linking.openURL(await send());
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(false);
    }
  };

  if (pending.isPending) {
    return (
      <Screen back testID="connect-screen">
        <PageHeader title={t('connect.title')} />
        <Skeleton label={t('connect.loading')} />
      </Screen>
    );
  }
  if (pending.isError) {
    return (
      <Screen back testID="connect-screen">
        <PageHeader title={t('connect.title')} />
        <ErrorNotice message={errorMessage(pending.error)} />
      </Screen>
    );
  }

  const client = isolateLtr(pending.data.clientName);
  return (
    <Screen back testID="connect-screen">
      <PageHeader title={t('connect.title')} />
      <Text style={styles.lead}>{t('connect.asks', { client })}</Text>
      <Card>
        <Text accessibilityRole="header" style={styles.heading}>
          {t('connect.sharedTitle')}
        </Text>
        {(['readings', 'targets', 'medications', 'insights'] as const).map((item) => (
          <View key={item} style={styles.item}>
            <Icon name="eye-outline" color={styles.body.color} />
            <Text style={styles.itemText}>{t(`connect.shared.${item}`)}</Text>
          </View>
        ))}
        <Text style={styles.body}>{t('connect.readOnly')}</Text>
        <Text style={styles.body}>{t('connect.provider', { client })}</Text>
        <Text style={styles.body}>{t('connect.remove')}</Text>
        <Text style={styles.host}>
          {t('connect.returnsTo', { host: isolateLtr(pending.data.redirectHost) })}
        </Text>
      </Card>
      {linked === true ? (
        <Card>
          {failure != null && <ErrorNotice message={failure} />}
          <PrimaryButton
            label={t('connect.allow', { client })}
            icon="check"
            onPress={() => void answer(() => approveWithSession(session, request))}
            testID="connect-allow"
          />
          <SecondaryButton
            label={t('connect.deny')}
            onPress={() => void answer(() => denyConnectRequest(apiClient, request))}
            testID="connect-deny"
          />
        </Card>
      ) : (
        <Card>
          <Text style={styles.body}>{t('connect.openAppHint')}</Text>
          <SecondaryButton
            label={t('connect.openApp')}
            icon="open-in-new"
            onPress={() =>
              void Linking.openURL(`heartbp://connect?request=${encodeURIComponent(request)}`)
            }
            testID="connect-open-app"
          />
          <Text style={styles.body}>{t('connect.codeHint')}</Text>
          <TextField
            label={t('link.codeField')}
            hint={t('link.codeFieldHint')}
            value={code}
            onChangeText={setCode}
            onSubmitEditing={() =>
              void answer(() => approveConnectRequest(apiClient, request, code))
            }
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            ltr
          />
          {failure != null && <ErrorNotice message={failure} />}
          <PrimaryButton
            label={t('connect.allow', { client })}
            icon="check"
            onPress={() => void answer(() => approveConnectRequest(apiClient, request, code))}
            testID="connect-allow"
          />
          <SecondaryButton
            label={t('connect.deny')}
            onPress={() => void answer(() => denyConnectRequest(apiClient, request))}
            testID="connect-deny"
          />
        </Card>
      )}
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    lead: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    host: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    item: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
    itemText: { ...tokens.type.body, color: tokens.color.ink, flexShrink: 1, textAlign: 'auto' },
  });
