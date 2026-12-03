import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { formatDate, formatNumber } from '@/core/i18n/format';
import { isolateLtr } from '@/core/i18n/isolate';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { ChoiceChips } from '@/core/ui/choice-chips';
import { Columns } from '@/core/ui/columns';
import { useLayout } from '@/core/ui/layout';
import { ListRow } from '@/core/ui/list-row';
import { Notice } from '@/core/ui/notice';
import { PageHeader } from '@/core/ui/page-header';
import { pageOf, Pagination } from '@/core/ui/pagination';
import { Screen } from '@/core/ui/screen';
import { SearchField } from '@/core/ui/search-field';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { ToggleChip } from '@/core/ui/toggle-chip';
import { localDateOf } from '@/features/medications/domain/local-time';

import { hospitalExtract, hospitals } from '../data/hospital-data';
import { shareHospitalData } from '../data/share-hospital-data';
import {
  EGYPT_AMBULANCE,
  hasEmergencyDepartment,
  listHospitals,
  roundedKm,
  type HospitalSort,
  type ListedHospital,
} from '../domain/hospitals';
import { EmergencyTag } from './emergency-tag';
import { HospitalDetails } from './hospital-details-screen';
import { LazyHospitalMap } from './lazy-hospital-map';
import { useOrigin, type Origin } from './use-origin';

const COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
const PAGE_SIZE = 20;
const sorts: readonly HospitalSort[] = ['distance', 'name'];

type Params = { q?: string; sort?: string; er?: string; page?: string };

export const openHospital = (id: string) =>
  router.push({ pathname: '/hospital/[id]', params: { id } });

// Search, sort, filter and page live in the route params, so on the web they are in the URL.
export function HospitalsScreen() {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const language = toLanguage(i18n.language);
  const { wide } = useLayout();
  const origin = useOrigin();
  const params = useLocalSearchParams<Params>();
  const query = params.q ?? '';
  const emergencyOnly = params.er === '1';
  const sort: HospitalSort =
    params.sort === 'name' || params.sort === 'distance'
      ? params.sort
      : origin.access === 'granted'
        ? 'distance'
        : 'name';
  const [selected, setSelected] = useState<string>();
  const update = (change: Params) => router.setParams({ page: undefined, ...change });

  const listed = useMemo(
    () => listHospitals(hospitals, { language, query, emergencyOnly, origin: origin.point, sort }),
    [language, query, emergencyOnly, origin.point, sort],
  );
  const shown = useMemo(() => listed.map((l) => l.hospital), [listed]);
  const current = pageOf(listed, Number(params.page ?? 1), PAGE_SIZE);
  const select = wide ? setSelected : openHospital;
  const chosen = hospitals.find((h) => h.id === selected);

  const chooseSort = (next: HospitalSort) => {
    if (next === 'distance' && origin.access === 'askable') void origin.allow();
    update({ sort: next });
  };

  const list = (
    <View style={styles.listColumn}>
      <SearchField
        label={t('hospitals.search')}
        hint={t('hospitals.searchHint')}
        value={query}
        onChangeText={(q) => update({ q: q === '' ? undefined : q })}
        testID="hospital-search"
      />
      <View style={styles.filters}>
        <ChoiceChips
          label={t('hospitals.sortLabel')}
          showLabel={false}
          options={sorts}
          value={sort}
          optionLabel={(option) =>
            option === 'distance' ? t('hospitals.sortNearest') : t('hospitals.sortName')
          }
          onSelect={chooseSort}
          testID="hospital-sort"
          variant="segmented"
        />
        <ToggleChip
          label={t('clinical.hospitals.emergencyFilter')}
          accessibilityLabel={t('clinical.hospitals.emergencyOnly')}
          checked={emergencyOnly}
          onToggle={() => update({ er: emergencyOnly ? undefined : '1' })}
          testID="emergency-only"
        />
      </View>
      <View style={styles.summary}>
        <Text accessibilityLiveRegion="polite" style={styles.count} testID="hospital-count">
          {t('hospitals.count', { count: listed.length })}
        </Text>
        <SortStatus origin={origin} sort={sort} />
      </View>
      {listed.length === 0 ? (
        <Text style={styles.body}>{t('hospitals.noMatch')}</Text>
      ) : (
        <View>
          {current.items.map((item) => (
            <HospitalRow
              key={item.hospital.id}
              item={item}
              selected={item.hospital.id === selected}
              onPress={select}
            />
          ))}
        </View>
      )}
      <Pagination
        page={current.page}
        pages={current.pages}
        onChange={(page) => router.setParams({ page: String(page) })}
        testID="hospital-pages"
      />
    </View>
  );

  const map = (
    <View style={styles.mapColumn}>
      <LazyHospitalMap shown={shown} all={hospitals} onSelect={select} />
      {wide && chosen != null && (
        <Card testID="hospital-panel">
          <HospitalDetails hospital={chosen} />
        </Card>
      )}
    </View>
  );

  return (
    <Screen testID="hospitals-screen" size="full">
      <PageHeader title={t('hospitals.title')} settings />
      <Notice text={t('clinical.hospitals.callNotice', { number: isolateLtr(EGYPT_AMBULANCE) })} />
      {wide ? (
        <Columns spans={[1, 1.25]} from="wide">
          {list}
          {map}
        </Columns>
      ) : (
        <>
          {map}
          {list}
        </>
      )}
      <Card>
        <Text accessibilityRole="header" style={styles.heading}>
          {t('hospitals.aboutTitle')}
        </Text>
        <Text style={styles.muted}>
          {t('hospitals.aboutBody', {
            date: formatDate(localDateOf(new Date(hospitalExtract.generatedAt)), language),
          })}
        </Text>
        <View style={styles.aboutActions}>
          <SecondaryButton
            label={t('hospitals.shareData')}
            icon="share-outline"
            onPress={() => void shareHospitalData(t('hospitals.shareTitle')).catch(() => undefined)}
            testID="share-hospital-data"
          />
          <SecondaryButton
            label={t('hospitals.openCopyright')}
            icon="open-outline"
            onPress={() => void Linking.openURL(COPYRIGHT_URL).catch(() => undefined)}
            testID="open-osm-copyright"
          />
        </View>
      </Card>
    </Screen>
  );
}

function SortStatus({ origin, sort }: { origin: Origin; sort: HospitalSort }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const text = (() => {
    if (sort === 'name') return t('hospitals.sortedByName');
    if (origin.access === 'blocked') return t('hospitals.locationBlocked');
    return origin.point == null ? t('hospitals.locating') : t('hospitals.sortedByDistance');
  })();
  return (
    <Text accessibilityLiveRegion="polite" style={styles.muted} testID="sort-status">
      {text}
    </Text>
  );
}

function HospitalRow({
  item,
  selected,
  onPress,
}: {
  item: ListedHospital;
  selected: boolean;
  onPress: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const distance =
    item.distanceKm == null
      ? undefined
      : t('hospitals.distance', { distance: formatNumber(roundedKm(item.distanceKm), language) });
  const emergency = hasEmergencyDepartment(item.hospital);
  return (
    <ListRow
      title={item.name}
      subtitle={distance}
      accessibilityLabel={[
        item.name,
        distance,
        emergency ? t('clinical.hospitals.emergencyListed') : null,
      ]
        .filter((x) => x != null)
        .join('. ')}
      onPress={() => onPress(item.hospital.id)}
      selected={selected}
      testID={`hospital-${item.hospital.id}`}
    >
      {emergency && <EmergencyTag />}
    </ListRow>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    muted: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    count: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    listColumn: { gap: tokens.space.md },
    mapColumn: { gap: tokens.space.lg },
    filters: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: tokens.space.sm },
    summary: { gap: tokens.space.xs },
    aboutActions: { gap: tokens.space.sm },
  });
