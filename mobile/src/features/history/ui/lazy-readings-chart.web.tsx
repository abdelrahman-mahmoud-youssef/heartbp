import { lazy, Suspense, type ComponentProps } from 'react';
import { StyleSheet, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import type { ReadingsChart } from './readings-chart';

const Chart = lazy(() =>
  import('./readings-chart').then(({ ReadingsChart: chart }) => ({ default: chart })),
);

export function LazyReadingsChart(props: ComponentProps<typeof ReadingsChart>) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Suspense fallback={<View style={styles.placeholder} />}>
      <Chart {...props} />
    </Suspense>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({ placeholder: { height: tokens.chartHeight } });
