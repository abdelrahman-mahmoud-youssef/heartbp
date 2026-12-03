import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatNumber } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { SecondaryButton } from './secondary-button';

export function pageOf<T>(
  items: readonly T[],
  requested: number,
  size: number,
): { items: readonly T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(Math.max(1, Number.isFinite(requested) ? Math.floor(requested) : 1), pages);
  return { items: items.slice((page - 1) * size, page * size), page, pages };
}

export function Pagination({
  page,
  pages,
  onChange,
  testID,
}: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
  testID: string;
}) {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  if (pages <= 1) return null;
  return (
    <View role="navigation" aria-label={t('pagination.label')} style={styles.bar} testID={testID}>
      <View>
        <SecondaryButton
          label={t('pagination.previous')}
          icon="chevron-back"
          iconDirectional
          disabled={page === 1}
          onPress={() => onChange(page - 1)}
          testID={`${testID}-previous`}
        />
      </View>
      <Text accessibilityLiveRegion="polite" style={styles.status}>
        {t('pagination.status', {
          page: formatNumber(page, language),
          pages: formatNumber(pages, language),
        })}
      </Text>
      <View>
        <SecondaryButton
          label={t('pagination.next')}
          icon="chevron-forward"
          iconDirectional
          disabled={page === pages}
          onPress={() => onChange(page + 1)}
          testID={`${testID}-next`}
        />
      </View>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: tokens.space.sm,
    },
    status: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'center' },
  });
