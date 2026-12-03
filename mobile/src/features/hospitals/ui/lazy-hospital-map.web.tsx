import { lazy, Suspense, type ComponentProps } from 'react';

import type { HospitalMap } from './hospital-map';

const Map = lazy(() => import('./hospital-map').then(({ HospitalMap: map }) => ({ default: map })));

// MapLibre is large, so the browser loads it only when a hospital screen opens.
export function LazyHospitalMap(props: ComponentProps<typeof HospitalMap>) {
  return (
    <Suspense fallback={null}>
      <Map {...props} />
    </Suspense>
  );
}
