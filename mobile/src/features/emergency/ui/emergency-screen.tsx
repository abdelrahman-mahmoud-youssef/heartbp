import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuditLog } from '@/core/audit/audit-log';
import { newId } from '@/core/db/ids';
import { isolateLtr } from '@/core/i18n/isolate';
import { useServices } from '@/core/providers';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { EmergencyCallButton } from '@/core/ui/emergency-call-button';
import { Icon } from '@/core/ui/icon';

import {
  useEmergencyAlert,
  useEmergencyLocation,
  useFixTime,
  type LocationState,
} from './use-emergency-alert';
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
  const location = useEmergencyLocation();
  const { alertContacts, contactCount, smsUnavailable } = useEmergencyAlert(location);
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
        <Pressable
          accessibilityRole="button"
          onPress={() => void alertContacts()}
          testID="alert-contacts"
          style={({ pressed }) => [styles.alert, pressed && styles.pressed]}
        >
          <Icon name="chatbubble-ellipses" color={styles.alertLabel.color} />
          <Text style={styles.alertLabel}>{t('clinical.emergency.alertContacts')}</Text>
        </Pressable>
        {contactCount === 0 && (
          <Text style={styles.body}>{t('clinical.emergency.noContacts')}</Text>
        )}
        {smsUnavailable && (
          <Text accessibilityLiveRegion="polite" style={styles.body}>
            {t('clinical.emergency.smsUnavailable')}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/nearest-hospitals')}
          testID="open-hospitals"
          style={({ pressed }) => [styles.alert, pressed && styles.pressed]}
        >
          <Icon name="medical" color={styles.alertLabel.color} />
          <Text style={styles.alertLabel}>{t('hospitals.open')}</Text>
        </Pressable>
        <LocationStatus state={location} />
      </ScrollView>
    </SafeAreaView>
  );
}

function LocationStatus({ state }: { state: LocationState }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const fixTime = useFixTime();
  const text = (() => {
    switch (state.status) {
      case 'locating':
        return t('clinical.emergency.locating');
      case 'fresh':
        return t('clinical.emergency.locationFresh');
      case 'lastKnown':
        return t('clinical.emergency.locationLastKnown', fixTime(state.fix));
      case 'off':
        return t('clinical.emergency.locationOff');
      case 'unavailable':
        return t('clinical.emergency.locationUnavailable');
    }
  })();
  return (
    <Text style={styles.body} testID="location-status">
      {text}
    </Text>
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
    alert: {
      minHeight: tokens.primaryButtonHeight,
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.lg,
      paddingVertical: tokens.space.sm,
      borderWidth: 2,
      borderColor: tokens.color.emergency,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.emergencyBackground,
    },
    alertLabel: {
      ...tokens.type.button,
      color: tokens.color.ink,
      textAlign: 'center',
      flexShrink: 1,
    },
    pressed: { opacity: tokens.pressedOpacity },
  });
