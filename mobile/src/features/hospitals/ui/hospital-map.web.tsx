import 'maplibre-gl/dist/maplibre-gl.css';

import {
  Map as MapLibreMap,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { useLayout } from '@/core/ui/layout';

import { boundsOf, type Hospital } from '../domain/hospitals';
import { localizedStyle, MAP_STYLE_URL } from '../domain/map-style';

type MapState = 'loading' | 'ready' | 'unavailable';

const SOURCE = 'hospitals';

setWorkerUrl('/maplibre-gl-worker.mjs');

function featuresOf(shown: readonly Hospital[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: shown.map((h) => ({
      type: 'Feature',
      properties: { id: h.id },
      geometry: { type: 'Point', coordinates: [h.longitude, h.latitude] },
    })),
  };
}

// The map only repeats the list, so screen readers and the keyboard skip it and use the list.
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
  const { wide } = useLayout();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const [state, setState] = useState<MapState>('loading');
  const bounds = useMemo(() => boundsOf(all), [all]);
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    let active = true;
    fetch(MAP_STYLE_URL)
      .then((response) => {
        if (!response.ok) throw new Error(`map style ${response.status}`);
        return response.json() as Promise<StyleSpecification>;
      })
      .then((style) => {
        if (!active) return;
        const created = new MapLibreMap({
          container: container.current as HTMLDivElement,
          style: localizedStyle(style, language),
          bounds,
          fitBoundsOptions: { padding: tokens.space.lg },
          keyboard: false,
          attributionControl: false,
        });
        created.getCanvas().tabIndex = -1;
        created.on('error', () => active && !created.loaded() && setState('unavailable'));
        created.on('load', () => {
          created.addSource(SOURCE, { type: 'geojson', data: featuresOf([]) });
          created.addLayer({
            id: 'hospital-points',
            type: 'circle',
            source: SOURCE,
            paint: {
              'circle-color': tokens.color.ink,
              'circle-radius': tokens.space.sm,
              'circle-stroke-color': tokens.color.surface,
              'circle-stroke-width': tokens.space.xs / 2,
            },
          });
          created.on('click', 'hospital-points', (event) => {
            const id = event.features?.[0]?.properties?.id;
            if (typeof id === 'string') select.current(id);
          });
          if (active) setState('ready');
        });
        map.current = created;
      })
      .catch(() => active && setState('unavailable'));
    return () => {
      active = false;
      map.current?.remove();
      map.current = null;
    };
  }, [language, bounds, tokens]);

  useEffect(() => {
    if (state !== 'ready') return;
    (map.current?.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(featuresOf(shown));
  }, [state, shown]);

  return (
    <View style={styles.frame}>
      {state !== 'ready' && (
        <Text style={styles.status} testID="map-status">
          {state === 'loading' ? t('hospitals.mapLoading') : t('hospitals.mapUnavailable')}
        </Text>
      )}
      {createElement('div', {
        ref: container,
        'aria-hidden': true,
        'data-testid': 'hospital-map',
        style: {
          display: state === 'unavailable' ? 'none' : 'block',
          height: wide ? tokens.breakpoint.contentMaxWidth * 0.75 : undefined,
          aspectRatio: wide ? undefined : '4 / 3',
          borderRadius: tokens.radius.card,
          overflow: 'hidden',
          boxShadow: tokens.elevation.raised.boxShadow,
        },
      })}
      {state === 'ready' && <Text style={styles.attribution}>{t('hospitals.mapAttribution')}</Text>}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    frame: { gap: tokens.space.xs },
    status: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
    attribution: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
