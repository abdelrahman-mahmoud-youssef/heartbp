import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { useRetryFailedSync, useSyncState } from './use-medications';

export function SyncStatus() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const state = useSyncState();
  const retry = useRetryFailedSync();

  const lines: string[] = [];
  if (state.phase === 'syncing') lines.push(t('sync.syncing'));
  else if (state.phase === 'offline') lines.push(t('sync.offline'));
  else if (state.phase === 'error') lines.push(t('sync.error'));
  else if (state.pending === 0 && state.failed === 0) {
    lines.push(state.lastSyncedAt == null ? t('sync.neverSynced') : t('sync.synced'));
  }
  if (state.pending > 0) lines.push(t('sync.pending', { count: state.pending }));

  return (
    <View accessibilityLiveRegion="polite" style={styles.box} testID="sync-status">
      {lines.map((line) => (
        <Text key={line} style={styles.text}>
          {line}
        </Text>
      ))}
      {state.failed > 0 && (
        <>
          <Text style={styles.failed}>{t('sync.failed', { count: state.failed })}</Text>
          <SecondaryButton label={t('sync.retry')} onPress={retry} />
        </>
      )}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    box: { gap: tokens.space.xs },
    text: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    failed: { ...tokens.type.label, color: tokens.color.destructive, textAlign: 'auto' },
  });
