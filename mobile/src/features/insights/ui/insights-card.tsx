import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { isolateLtr } from '@/core/i18n/isolate';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { Icon } from '@/core/ui/icon';
import { useDoseHistory, useToday } from '@/features/medications/ui/use-medications';
import { clinicalDefaults } from '@/features/readings/domain/clinical-data';
import type { Average } from '@/features/readings/domain/summary';
import { useEvaluatedReadings } from '@/features/readings/ui/use-readings';

import { readingInsights, type Insight } from '../domain/insights';

const value = (a: Average) => isolateLtr(`${a.systolicMmhg}/${a.diastolicMmhg}`);

function useDescribe() {
  const { t } = useTranslation();
  return (insight: Insight): string => {
    switch (insight.kind) {
      case 'timeOfDay': {
        const values = { morning: value(insight.morning), evening: value(insight.evening) };
        return insight.higher === 'morning'
          ? t('clinical.insights.timeOfDay.morning', values)
          : t('clinical.insights.timeOfDay.evening', values);
      }
      case 'weekend': {
        const values = { weekend: value(insight.weekend), weekdays: value(insight.weekdays) };
        return insight.higher === 'weekend'
          ? t('clinical.insights.weekend.weekend', values)
          : t('clinical.insights.weekend.weekdays', values);
      }
      case 'afterMissedDose':
        return t('clinical.insights.afterMissedDose', {
          afterMissed: value(insight.afterMissed),
          afterTaken: value(insight.afterTaken),
        });
      case 'trend': {
        const values = { earlier: value(insight.earlier), later: value(insight.later) };
        return insight.direction === 'down'
          ? t('clinical.insights.trend.down', values)
          : t('clinical.insights.trend.up', values);
      }
    }
  };
}

const icons: Record<Insight['kind'], ComponentProps<typeof Icon>['name']> = {
  timeOfDay: 'time-outline',
  weekend: 'calendar-outline',
  afterMissedDose: 'medkit-outline',
  trend: 'analytics-outline',
};

export function InsightsCard({ showEmpty = false }: { showEmpty?: boolean }) {
  const { t } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const describe = useDescribe();
  const { readings } = useEvaluatedReadings();
  const { data: doses } = useDoseHistory(useToday());
  const insights = readingInsights(readings, doses, new Date(), clinicalDefaults.insights);
  if (insights.length === 0 && !showEmpty) return null;
  return (
    <Card testID="insights-card">
      <Text accessibilityRole="header" style={styles.heading}>
        {t('clinical.insights.title')}
      </Text>
      {insights.length === 0 ? (
        <Text style={styles.muted}>{t('clinical.insights.none')}</Text>
      ) : (
        insights.map((insight, index) => {
          return (
            <View
              key={insight.kind}
              accessible
              style={[styles.row, index > 0 && styles.divided]}
              testID={`insight-${insight.kind}`}
            >
              <View style={styles.icon}>
                <Icon name={icons[insight.kind]} color={tokens.color.ink} />
              </View>
              <View style={styles.text}>
                <Text style={styles.body}>{describe(insight)}</Text>
                <Text style={styles.muted}>{t('clinical.insights.doctor')}</Text>
              </View>
            </View>
          );
        })
      )}
    </Card>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    row: { flexDirection: 'row', gap: tokens.space.md, paddingVertical: tokens.space.sm },
    divided: {
      paddingTop: tokens.space.md,
      borderTopWidth: 1,
      borderTopColor: tokens.color.divider,
    },
    icon: {
      width: tokens.touchTarget,
      height: tokens.touchTarget,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.sunken,
    },
    text: { flex: 1, gap: tokens.space.xs },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    muted: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
