import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDate, formatNumber } from '@/core/i18n/format';
import { isolateLtr } from '@/core/i18n/isolate';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Icon } from '@/core/ui/icon';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { TextField } from '@/core/ui/text-field';
import { localDateOf } from '@/features/medications/domain/local-time';

import { hospitalExtract, hospitals } from '../data/hospital-data';
import { shareHospitalData } from '../data/share-hospital-data';
import {
  EGYPT_AMBULANCE,
  hasEmergencyDepartment,
  listHospitals,
  roundedKm,
  type ListedHospital,
} from '../domain/hospitals';
import { HospitalMap } from './hospital-map';
import { useOrigin, type Origin } from './use-origin';

const COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

export const openHospital = (id: string) =>
  router.push({ pathname: '/hospital/[id]', params: { id } });

export function HospitalsScreen() {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const language = toLanguage(i18n.language);
  const origin = useOrigin();
  const [query, setQuery] = useState('');
  const [emergencyOnly, setEmergencyOnly] = useState(false);
  const listed = useMemo(
    () => listHospitals(hospitals, { language, query, emergencyOnly, origin: origin.point }),
    [language, query, emergencyOnly, origin.point],
  );
  const shown = useMemo(() => listed.map((l) => l.hospital), [listed]);

  return (
    <Screen testID="hospitals-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('hospitals.title')}
      </Text>
      <Text style={styles.notice}>
        {t('clinical.hospitals.dataNotice', { number: isolateLtr(EGYPT_AMBULANCE) })}
      </Text>
      <SortStatus origin={origin} />
      <TextField
        label={t('hospitals.search')}
        hint={t('hospitals.searchHint')}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        returnKeyType="search"
        testID="hospital-search"
      />
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: emergencyOnly }}
        onPress={() => setEmergencyOnly((on) => !on)}
        testID="emergency-only"
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
      >
        <Icon
          name={emergencyOnly ? 'checkbox' : 'square-outline'}
          color={styles.toggleText.color}
        />
        <Text style={styles.toggleText}>{t('clinical.hospitals.emergencyOnly')}</Text>
      </Pressable>
      <HospitalMap shown={shown} all={hospitals} onSelect={openHospital} />
      <Text accessibilityLiveRegion="polite" style={styles.count} testID="hospital-count">
        {t('hospitals.count', { count: listed.length })}
      </Text>
      {listed.length === 0 ? (
        <Text style={styles.body}>{t('hospitals.noMatch')}</Text>
      ) : (
        <View style={styles.list}>
          {listed.map((item) => (
            <HospitalRow key={item.hospital.id} item={item} />
          ))}
        </View>
      )}
      <Text accessibilityRole="header" style={styles.heading}>
        {t('hospitals.aboutTitle')}
      </Text>
      <Text style={styles.body}>
        {t('hospitals.aboutBody', {
          date: formatDate(localDateOf(new Date(hospitalExtract.generatedAt)), language),
        })}
      </Text>
      <SecondaryButton
        label={t('hospitals.shareData')}
        onPress={() => void shareHospitalData(t('hospitals.shareTitle')).catch(() => undefined)}
        testID="share-hospital-data"
      />
      <SecondaryButton
        label={t('hospitals.openCopyright')}
        onPress={() => void Linking.openURL(COPYRIGHT_URL).catch(() => undefined)}
        testID="open-osm-copyright"
      />
    </Screen>
  );
}

function SortStatus({ origin }: { origin: Origin }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const text = (() => {
    switch (origin.access) {
      case 'checking':
        return t('hospitals.sortedByName');
      case 'granted':
        return origin.point == null ? t('hospitals.locating') : t('hospitals.sortedByDistance');
      case 'askable':
        return t('hospitals.sortedByName');
      case 'blocked':
        return t('hospitals.locationBlocked');
    }
  })();
  return (
    <>
      <Text accessibilityLiveRegion="polite" style={styles.body} testID="sort-status">
        {text}
      </Text>
      {origin.access === 'askable' && (
        <SecondaryButton
          label={t('hospitals.allowLocation')}
          onPress={() => void origin.allow()}
          testID="allow-location"
        />
      )}
    </>
  );
}

function HospitalRow({ item }: { item: ListedHospital }) {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const language = toLanguage(i18n.language);
  const distance =
    item.distanceKm == null
      ? null
      : t('hospitals.distance', { distance: formatNumber(roundedKm(item.distanceKm), language) });
  const emergency = hasEmergencyDepartment(item.hospital)
    ? t('clinical.hospitals.emergencyListed')
    : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[item.name, distance, emergency].filter((x) => x != null).join('. ')}
      onPress={() => openHospital(item.hospital.id)}
      testID={`hospital-${item.hospital.id}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Text style={styles.rowName}>{item.name}</Text>
      {distance != null && <Text style={styles.rowDetail}>{distance}</Text>}
      {emergency != null && <Text style={styles.rowDetail}>{emergency}</Text>}
    </Pressable>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    notice: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    count: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    toggle: {
      minHeight: tokens.touchTarget,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.sm,
    },
    toggleText: { ...tokens.type.body, color: tokens.color.ink, flexShrink: 1, textAlign: 'auto' },
    list: { borderTopWidth: 1, borderColor: tokens.color.outline },
    row: {
      minHeight: tokens.touchTarget,
      justifyContent: 'center',
      gap: tokens.space.xs,
      paddingVertical: tokens.space.sm,
      borderBottomWidth: 1,
      borderColor: tokens.color.outline,
    },
    rowName: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    rowDetail: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
    pressed: { opacity: tokens.pressedOpacity },
  });
