import type { ReactNode } from 'react';
import { View } from 'react-native';

export const fakeMap = {
  styles: [] as unknown[],
  sources: [] as { data: unknown; onPress?: (event: unknown) => void }[],
  reset() {
    this.styles = [];
    this.sources = [];
  },
};

export function Map({ mapStyle, children }: { mapStyle: unknown; children?: ReactNode }) {
  fakeMap.styles.push(mapStyle);
  return <View testID="maplibre-map">{children}</View>;
}

export function Camera() {
  return null;
}

export function GeoJSONSource(props: {
  data: unknown;
  onPress?: (event: unknown) => void;
  children?: ReactNode;
}) {
  fakeMap.sources.push(props);
  return <View>{props.children}</View>;
}

export function Layer() {
  return null;
}
