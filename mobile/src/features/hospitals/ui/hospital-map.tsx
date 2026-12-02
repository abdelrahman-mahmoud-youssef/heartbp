import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  type StyleSpecification,
} from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { boundsOf, type Hospital } from '../domain/hospitals';
import { localizedStyle, MAP_STYLE_URL } from '../domain/map-style';

type MapState =
  | { status: 'loading' }
  | { status: 'ready'; style: StyleSpecification }
  | { status: 'unavailable' };

// The map only repeats the list for sighted users, so screen readers skip it and use the list.
export function HospitalMap({
  shown,
  all,
  onSelect,
}: {
  shown: readonly Hospital[];
  all: readonly Hospital[];
  onSelect: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const tokens = useTokens();
  const language = toLanguage(i18n.language);
  const [state, setState] = useState<MapState>({ status: 'loading' });
  const bounds = useMemo(() => boundsOf(all), [all]);
  const points = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: shown.map((h) => ({
        type: 'Feature',
        properties: { id: h.id },
        geometry: { type: 'Point', coordinates: [h.longitude, h.latitude] },
      })),
    }),
    [shown],
  );

  useEffect(() => {
    let active = true;
    fetch(MAP_STYLE_URL)
      .then((response) => {
        if (!response.ok) throw new Error(`map style ${response.status}`);
        return response.json() as Promise<StyleSpecification>;
      })
      .then(
        (style) => active && setState({ status: 'ready', style: localizedStyle(style, language) }),
        () => active && setState({ status: 'unavailable' }),
      );
    return () => {
      active = false;
    };
  }, [language]);

  if (state.status !== 'ready') {
    return (
      <Text style={styles.status} testID="map-status">
        {state.status === 'loading' ? t('hospitals.mapLoading') : t('hospitals.mapUnavailable')}
      </Text>
    );
  }

  return (
    <View style={styles.frame}>
      <View
        style={styles.map}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        testID="hospital-map"
      >
        <Map
          style={styles.fill}
          mapStyle={state.style}
          attribution={false}
          logo={false}
          compass={false}
          onDidFailLoadingMap={() => setState({ status: 'unavailable' })}
        >
          <Camera
            initialViewState={{
              bounds,
              padding: {
                top: tokens.space.lg,
                bottom: tokens.space.lg,
                left: tokens.space.lg,
                right: tokens.space.lg,
              },
            }}
          />
          <GeoJSONSource
            id="hospitals"
            data={points}
            onPress={(event) => {
              const id = event.nativeEvent.features[0]?.properties?.id;
              if (typeof id === 'string') onSelect(id);
            }}
          >
            <Layer
              type="circle"
              id="hospital-points"
              paint={{
                'circle-color': tokens.color.emergency,
                'circle-radius': tokens.space.sm,
                'circle-stroke-color': tokens.color.surface,
                'circle-stroke-width': tokens.space.xs / 2,
              }}
            />
          </GeoJSONSource>
        </Map>
      </View>
      <Text style={styles.attribution}>{t('hospitals.mapAttribution')}</Text>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    frame: { gap: tokens.space.xs },
    map: {
      aspectRatio: 1,
      borderRadius: tokens.radius.control,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: tokens.color.outline,
    },
    fill: { flex: 1 },
    status: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
    attribution: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
