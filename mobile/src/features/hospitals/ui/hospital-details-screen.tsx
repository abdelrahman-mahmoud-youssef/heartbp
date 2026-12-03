import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';

import { formatList, formatNumber } from '@/core/i18n/format';
import { isolateLtr } from '@/core/i18n/isolate';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Notice } from '@/core/ui/notice';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { hospitals } from '../data/hospital-data';
import {
  directionsUrl,
  distanceKm,
  EGYPT_AMBULANCE,
  hasEmergencyDepartment,
  hospitalName,
  roundedKm,
  type Hospital,
} from '../domain/hospitals';
import { EmergencyTag } from './emergency-tag';
import { useOrigin } from './use-origin';

const ADDRESS_ORDER = ['housenumber', 'street', 'suburb', 'district', 'city', 'postcode'] as const;

const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

export function HospitalDetailsScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const hospital = hospitals.find((h) => h.id === id);

  if (hospital == null) {
    return (
      <Screen testID="hospital-details-screen">
        <Text style={styles.body}>{t('hospitals.notFound')}</Text>
      </Screen>
    );
  }
  return (
    <Screen testID="hospital-details-screen">
      <HospitalDetails hospital={hospital} />
    </Screen>
  );
}

export function HospitalDetails({ hospital }: { hospital: Hospital }) {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const language = toLanguage(i18n.language);
  const origin = useOrigin();
  const phone = hospital.phones?.[0];
  const address =
    hospital.address == null
      ? null
      : formatList(
          ADDRESS_ORDER.flatMap((part) => hospital.address?.[part] ?? []),
          language,
        );
  const os = Platform.OS === 'ios' ? 'ios' : 'android';
  const directions = os === 'ios' ? t('hospitals.directionsIos') : t('hospitals.directionsAndroid');
  const call = phone == null ? null : t('hospitals.call', { phone: isolateLtr(phone) });

  return (
    <View style={styles.details}>
      <Text accessibilityRole="header" style={styles.title}>
        {hospitalName(hospital, language)}
      </Text>
      {origin.point != null && (
        <Text style={styles.body} testID="hospital-distance">
          {t('hospitals.distance', {
            distance: formatNumber(roundedKm(distanceKm(origin.point, hospital)), language),
          })}
        </Text>
      )}
      {hasEmergencyDepartment(hospital) && <EmergencyTag />}
      {address != null && <Text style={styles.body}>{t('hospitals.address', { address })}</Text>}
      {call == null ? (
        <>
          <Text style={styles.body}>{t('hospitals.noPhone')}</Text>
          <PrimaryButton
            icon="navigate-outline"
            label={directions}
            onPress={() => open(directionsUrl(hospital, os))}
            testID="hospital-directions"
          />
        </>
      ) : (
        <>
          <PrimaryButton
            icon="call"
            label={call}
            onPress={() => open(`tel:${phone}`)}
            testID="hospital-call"
          />
          <SecondaryButton
            icon="navigate-outline"
            label={directions}
            onPress={() => open(directionsUrl(hospital, os))}
            testID="hospital-directions"
          />
        </>
      )}
      <Notice text={t('clinical.hospitals.callNotice', { number: isolateLtr(EGYPT_AMBULANCE) })} />
      <Text style={styles.attribution}>{t('hospitals.dataAttribution')}</Text>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    details: { gap: tokens.space.md },
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    attribution: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
