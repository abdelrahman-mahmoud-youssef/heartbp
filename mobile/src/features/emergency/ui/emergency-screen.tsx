import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuditLog } from '@/core/audit/audit-log';
import { newId } from '@/core/db/ids';
import { isolateLtr } from '@/core/i18n/isolate';
import { useServices } from '@/core/providers';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { EmergencyCallButton } from '@/core/ui/emergency-call-button';

import { useEmergencyCall } from './use-emergency-call';

// The plainest screen in the app, outside every guard: it never waits for the database or the network.
export function EmergencyScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { database } = useServices();
  const { reading } = useLocalSearchParams<{ reading?: string }>();
  const logCall = useCallback(() => {
    if (database.status !== 'ready') return;
    new AuditLog(database.db, newId, () => new Date()).record('call_launched', reading ?? null);
  }, [database, reading]);
  const { emergency, call } = useEmergencyCall(logCall);
  const number = emergency.number;

  return (
    <SafeAreaView style={styles.safeArea} testID="emergency-screen">
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          {t('clinical.emergency.title')}
        </Text>
        <EmergencyCallButton
          label={
            number == null
              ? t('clinical.emergency.callNoNumber')
              : t('clinical.emergency.call', { number: isolateLtr(number) })
          }
          onPress={call}
          testID="call-ambulance"
        />
        <Text style={styles.body}>
          {number == null
            ? t('clinical.emergency.noNumber')
            : t('clinical.emergency.numberHint', { number: isolateLtr(number) })}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: tokens.color.emergencyBackground },
    content: {
      flexGrow: 1,
      gap: tokens.space.lg,
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.xl,
    },
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
  });
