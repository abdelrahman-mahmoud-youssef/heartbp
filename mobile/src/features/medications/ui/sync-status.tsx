import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Icon } from '@/core/ui/icon';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { useRetryFailedSync, useSyncState } from './use-medications';

export function SyncStatus() {
  const { t } = useTranslation();
  const tokens = useTokens();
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
  const saved =
    state.phase === 'idle' &&
    state.lastSyncedAt != null &&
    state.pending === 0 &&
    state.failed === 0;

  return (
    <View accessibilityLiveRegion="polite" style={styles.box} testID="sync-status">
      {lines.map((line) => (
        <View key={line} style={styles.line}>
          <Icon
            name={saved ? 'checkmark-circle-outline' : 'sync-outline'}
            color={saved ? tokens.color.statusWithin : tokens.color.inkMuted}
            size={tokens.iconSizeSmall}
          />
          <Text style={styles.text}>{line}</Text>
        </View>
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
    line: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs },
    text: { ...tokens.type.label, color: tokens.color.inkMuted, flexShrink: 1, textAlign: 'auto' },
    failed: { ...tokens.type.label, color: tokens.color.destructive, textAlign: 'auto' },
  });
