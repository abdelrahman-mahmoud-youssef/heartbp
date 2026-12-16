import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatDate } from '@/core/i18n/format';
import { isolateLtr } from '@/core/i18n/isolate';
import { toLanguage } from '@/core/i18n/language';
import { errorMessage } from '@/core/network/error-messages';
import { useServices } from '@/core/providers';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { ErrorNotice } from '@/core/ui/error-notice';
import { Screen } from '@/core/ui/screen';
import { Skeleton } from '@/core/ui/skeleton';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { localDateOf } from '@/features/medications/domain/local-time';

import { listDevices, removeDevice, type LinkedDevice } from '../data/account-api';

const DEVICES = ['devices'];

const kindKey = {
  ios: 'link.kindIos',
  android: 'link.kindAndroid',
  web: 'link.kindWeb',
} as const;

export function DevicesScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { session } = useServices();
  const devices = useQuery({ queryKey: DEVICES, queryFn: () => listDevices(session) });

  return (
    <Screen back testID="devices-screen" sheet>
      <Text accessibilityRole="header" style={styles.title}>
        {t('link.devicesTitle')}
      </Text>
      <Text style={styles.body}>{t('link.devicesHint')}</Text>
      {devices.isPending && <Skeleton label={t('link.devicesLoading')} />}
      {devices.isError && <ErrorNotice message={errorMessage(devices.error)} />}
      {devices.data?.map((device) => (
        <DeviceRow key={device.id} device={device} />
      ))}
    </Screen>
  );
}

function DeviceRow({ device }: { device: LinkedDevice }) {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { session } = useServices();
  const queryClient = useQueryClient();
  const language = toLanguage(i18n.language);
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => removeDevice(session, device.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: DEVICES }),
  });
  const name =
    device.kind === 'mcp' && device.name != null
      ? t('link.kindMcp', { name: isolateLtr(device.name) })
      : device.kind != null && device.kind in kindKey
        ? t(kindKey[device.kind as keyof typeof kindKey])
        : t('link.kindUnknown');

  return (
    <View style={styles.row} testID={`device-${device.id}`}>
      <Text style={styles.name}>{device.current ? t('link.thisDevice', { name }) : name}</Text>
      <Text style={styles.detail}>
        {t('link.linkedOn', { date: formatDate(localDateOf(device.createdAt), language) })}
      </Text>
      <Text style={styles.detail}>
        {t('link.lastUsed', { date: formatDate(localDateOf(device.lastUsedAt), language) })}
      </Text>
      {remove.isError && <ErrorNotice message={errorMessage(remove.error)} />}
      {!device.current && !confirming && (
        <SecondaryButton
          label={t('link.remove')}
          accessibilityLabel={t('link.removeNamed', { name })}
          tone="destructive"
          onPress={() => setConfirming(true)}
          testID={`remove-${device.id}`}
        />
      )}
      {confirming && (
        <>
          <Text style={styles.body}>{t('link.removeConfirmBody')}</Text>
          <SecondaryButton
            label={t('link.removeConfirm')}
            tone="destructive"
            disabled={remove.isPending}
            onPress={() => remove.mutate()}
            testID={`confirm-remove-${device.id}`}
          />
          <SecondaryButton label={t('link.removeKeep')} onPress={() => setConfirming(false)} />
        </>
      )}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    row: {
      gap: tokens.space.xs,
      paddingVertical: tokens.space.md,
      borderBottomWidth: 1,
      borderColor: tokens.color.outline,
    },
    name: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    detail: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
