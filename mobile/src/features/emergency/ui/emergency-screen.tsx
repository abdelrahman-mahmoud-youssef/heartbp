import { router, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuditLog } from '@/core/audit/audit-log';
import { newId } from '@/core/db/ids';
import { isolateLtr } from '@/core/i18n/isolate';
import { useServices } from '@/core/providers';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { BackButton } from '@/core/ui/back-button';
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
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.group}>
          <Text accessibilityRole="header" style={styles.title}>
            {t('clinical.emergency.title')}
          </Text>
          <EmergencyCallButton
            label={t('clinical.emergency.call', { number: isolateLtr(number) })}
            onPress={call}
            testID="call-ambulance"
          />
          <Text style={styles.body}>
            {t('clinical.emergency.numberHint', { number: isolateLtr(number) })}
          </Text>
        </View>
        <View style={styles.group}>
          <Pressable
            accessibilityRole="button"
            onPress={() => void alertContacts()}
            testID="alert-contacts"
            style={({ pressed }) => [styles.alert, pressed && styles.pressed]}
          >
            <Icon name="message-text" color={styles.alertLabel.color} />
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
            <Icon name="hospital-building" color={styles.alertLabel.color} />
            <Text style={styles.alertLabel}>{t('hospitals.open')}</Text>
          </Pressable>
        </View>
        <LocationStatus state={location} />
      </ScrollView>
      <View style={styles.topBar}>
        <BackButton kind="close" />
      </View>
    </SafeAreaView>
  );
}

function LocationStatus({ state }: { state: LocationState }) {
  const { t } = useTranslation();
  const tokens = useTokens();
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
    <View style={styles.location}>
      <Icon name="map-marker-outline" color={tokens.color.ink} />
      <Text style={styles.locationText} testID="location-status">
        {text}
      </Text>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      flexDirection: 'column-reverse',
      backgroundColor: tokens.color.emergencyBackground,
    },
    topBar: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      paddingHorizontal: tokens.space.md,
      paddingTop: tokens.space.sm,
    },
    scroll: { flex: 1 },
    content: {
      flexGrow: 1,
      justifyContent: 'space-between',
      gap: tokens.space.xl,
      paddingHorizontal: tokens.space.md,
      paddingTop: tokens.space.md,
      paddingBottom: tokens.space.xl,
    },
    group: { gap: tokens.space.lg },
    location: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: tokens.space.md,
      padding: tokens.space.lg,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.sunken,
    },
    locationText: { ...tokens.type.body, color: tokens.color.ink, flex: 1, textAlign: 'auto' },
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
      borderRadius: tokens.radius.pill,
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
