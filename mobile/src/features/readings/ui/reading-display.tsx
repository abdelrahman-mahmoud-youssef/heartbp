import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatDate, formatList, formatTime } from '@/core/i18n/format';
import i18n from '@/core/i18n/i18n';
import { toLanguage, type Language } from '@/core/i18n/language';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { ColorRole, Tokens } from '@/core/theme/tokens';
import { Icon } from '@/core/ui/icon';
import { ltrLayout } from '@/core/i18n/isolate';
import { localDateOf } from '@/features/medications/domain/local-time';

import type { ReadingStatus } from '../domain/evaluate-reading';

const pad = (n: number) => String(n).padStart(2, '0');

export function readingWhen(at: Date, language: Language): string {
  return i18n.t('readings.when', {
    date: formatDate(localDateOf(at), language),
    time: formatTime(`${pad(at.getHours())}:${pad(at.getMinutes())}`, language),
  });
}

// The reading numeral: large, tabular, left to right, always with its unit (heartbp-ui-design).
export function ReadingValue({
  systolicMmhg,
  diastolicMmhg,
  pulseBpm,
  size = 'large',
}: {
  systolicMmhg: number;
  diastolicMmhg: number;
  pulseBpm: number | null;
  size?: 'large' | 'compact';
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const label = [
    t('readings.valueLabel', { systolic: systolicMmhg, diastolic: diastolicMmhg }),
    pulseBpm == null ? null : t('readings.pulseLabel', { pulse: pulseBpm }),
  ]
    .filter((part) => part != null)
    .join(', ');
  return (
    <View accessible accessibilityLabel={label} style={styles.value}>
      <View style={styles.ltr}>
        <Text style={size === 'large' ? styles.numeral : styles.compactNumeral}>
          {`${systolicMmhg}/${diastolicMmhg}`}
        </Text>
        <Text style={styles.unit}>{t('readings.mmhg')}</Text>
      </View>
      {pulseBpm != null && (
        <Text style={styles.pulse}>{t('readings.pulseValue', { pulse: pulseBpm })}</Text>
      )}
    </View>
  );
}

const statusLook: Record<
  ReadingStatus['kind'],
  { icon: ComponentProps<typeof Icon>['name']; color: ColorRole }
> = {
  severe: { icon: 'warning', color: 'statusSevere' },
  above: { icon: 'arrow-up-circle', color: 'statusAbove' },
  below: { icon: 'arrow-down-circle', color: 'statusBelow' },
  within: { icon: 'checkmark-circle', color: 'statusWithin' },
  category: { icon: 'information-circle', color: 'inkMuted' },
};

// Every status shows a text label, an icon and a color, never color alone.
export function ReadingStatusLine({ status, testID }: { status: ReadingStatus; testID?: string }) {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const look = statusLook[status.kind];
  const measures = (kinds: readonly string[]) =>
    formatList(
      kinds.map((m) => t(`clinical.measure.${m}` as 'clinical.measure.systolic')),
      language,
    );
  const label = (() => {
    switch (status.kind) {
      case 'severe':
        return t('clinical.status.severe');
      case 'above':
        return t('clinical.status.above', { measures: measures(status.measures) });
      case 'below':
        return t('clinical.status.below', { measures: measures(status.measures) });
      case 'within':
        return t('clinical.status.within');
      case 'category':
        return t('clinical.status.category', {
          category: t(`clinical.category.${status.name}` as 'clinical.category.normal'),
        });
    }
  })();
  return (
    <View style={styles.status} testID={testID}>
      <Icon name={look.icon} color={tokens.color[look.color]} />
      <Text style={[styles.statusText, { color: tokens.color[look.color] }]}>{label}</Text>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    value: { gap: tokens.space.xs, alignItems: 'flex-start' },
    ltr: { ...ltrLayout, flexDirection: 'row', alignItems: 'baseline', gap: tokens.space.sm },
    numeral: { ...tokens.type.readingNumeral, color: tokens.color.ink },
    compactNumeral: {
      ...tokens.type.heading,
      fontVariant: ['tabular-nums'],
      color: tokens.color.ink,
    },
    unit: { ...tokens.type.label, color: tokens.color.inkMuted },
    pulse: { ...tokens.type.body, fontVariant: ['tabular-nums'], color: tokens.color.ink },
    status: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
    statusText: { ...tokens.type.label, flexShrink: 1, textAlign: 'auto' },
  });
