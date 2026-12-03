import type { StyleSpecification, SymbolLayerSpecification } from '@maplibre/maplibre-react-native';

import type { Language } from '@/core/i18n/language';

export const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

type TextField = NonNullable<SymbolLayerSpecification['layout']>['text-field'];

const LABELS: Record<Language, TextField> = {
  ar: ['coalesce', ['get', 'name:ar'], ['get', 'name']],
  en: ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']],
};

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
        : layer,
    ),
  };
}
