import type { StyleSpecification, SymbolLayerSpecification } from '@maplibre/maplibre-react-native';

import type { Language } from '@/core/i18n/language';
import { light } from '@/core/theme/tokens';

export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

type TextField = NonNullable<SymbolLayerSpecification['layout']>['text-field'];

const LABELS: Record<Language, TextField> = {
  ar: ['coalesce', ['get', 'name:ar'], ['get', 'name']],
  en: ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']],
};

type Paintable = { id: string; type: string; paint?: Record<string, unknown> };

// Land and water in the app's warm palette (heartbp-ui-design); roads and labels keep the hosted look.
function warmPaint(layer: Paintable): Paintable {
  if (layer.type === 'background') {
    return { ...layer, paint: { ...layer.paint, 'background-color': light.color.paper } };
  }
  if (layer.type === 'fill' && layer.id.startsWith('water')) {
    return { ...layer, paint: { ...layer.paint, 'fill-color': light.color.statusBelowSoft } };
  }
  if (layer.type === 'fill' && (layer.id.startsWith('park') || layer.id.startsWith('landcover'))) {
    return { ...layer, paint: { ...layer.paint, 'fill-color': light.color.statusWithinSoft } };
  }
  return layer;
}

// The hosted style puts the Latin transliteration first; place names follow the app language instead.
// Generic so the phone's and the browser's copies of the style types both fit.
export function localizedStyle<S extends { layers: readonly unknown[] }>(
  style: S,
  language: Language,
): S {
  return {
    ...style,
    layers: (style.layers as StyleSpecification['layers']).map((layer) =>
      layer.type === 'symbol' &&
      JSON.stringify(layer.layout?.['text-field'] ?? '').includes('"name')
        ? { ...layer, layout: { ...layer.layout, 'text-field': LABELS[language] } }
        : warmPaint(layer as Paintable),
    ),
  };
}
