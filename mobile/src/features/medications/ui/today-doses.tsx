import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatDate, formatTime } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { ColorRole, Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { Icon } from '@/core/ui/icon';
import { PrimaryButton } from '@/core/ui/primary-button';
import { SecondaryButton } from '@/core/ui/secondary-button';

import type { DoseStatus } from '../domain/medication';
import { useMarkDose, useSlotDose, useToday, useTodayDoses } from './use-medications';

export const doseStatusLook: Record<
  DoseStatus,
  { icon: ComponentProps<typeof Icon>['name']; color: ColorRole; mark: ColorRole }
> = {
  taken: { icon: 'checkmark-circle-outline', color: 'statusWithin', mark: 'statusWithin' },
  missed: { icon: 'close-circle-outline', color: 'statusSevere', mark: 'statusSevere' },
  skipped: { icon: 'remove-circle-outline', color: 'inkMuted', mark: 'divider' },
  pending: { icon: 'time-outline', color: 'inkMuted', mark: 'accent' },
};

export function TodayDoses({ addButton = false }: { addButton?: boolean }) {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const { slot } = useLocalSearchParams<{ slot?: string }>();
  const today = useToday();
  const { data: todayDoses } = useTodayDoses(today);
  const { data: slotDoses } = useSlotDose(slot);
  const doses = slotDoses.some((d) => !d.scheduledLocal.startsWith(today))
    ? [...slotDoses, ...todayDoses]
    : todayDoses;
  const mark = useMarkDose();
  const [tooLate, setTooLate] = useState<string>();
  const taken = doses.filter((d) => d.status === 'taken').length;

  const act = (id: string, status: 'taken' | 'skipped') => {
    setTooLate(mark(id, status) ? undefined : id);
  };

  return (
    <Card style={styles.card} testID="today-doses">
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.heading}>
          {t('today.dosesTitle')}
        </Text>
        {doses.length > 0 && (
          <Text style={styles.count}>{t('today.takenCount', { taken, total: doses.length })}</Text>
        )}
      </View>
      {doses.length === 0 ? (
        <>
          <Text style={styles.empty}>{t('today.empty')}</Text>
          {addButton && (
            <SecondaryButton
              label={t('medications.add')}
              icon="add"
              onPress={() => router.push('/medication/new')}
              testID="today-add-medication"
            />
          )}
        </>
      ) : (
        doses.map((dose, index) => {
          const time = formatTime(dose.scheduledLocal.slice(11), language);
          const statusLabel = t(`today.status.${dose.status}`);
          const look = doseStatusLook[dose.status];
          const isHighlighted = `${dose.medicationId}|${dose.scheduledLocal}` === slot;
          return (
            <View
              key={dose.id}
              testID={`dose-${dose.id}`}
              style={[styles.row, index > 0 && styles.divided, isHighlighted && styles.highlighted]}
            >
              <View style={[styles.mark, { backgroundColor: tokens.color[look.mark] }]} />
              <View style={styles.main}>
                <View
                  accessible
                  accessibilityLabel={t('today.doseLabel', {
                    time,
                    name: dose.name,
                    dose: dose.doseText,
                    status: statusLabel,
                  })}
                  style={styles.summary}
                >
                  {!dose.scheduledLocal.startsWith(today) && (
                    <Text style={styles.muted}>
                      {formatDate(dose.scheduledLocal.slice(0, 10), language)}
                    </Text>
                  )}
                  <View style={styles.titleRow}>
                    <Text style={styles.time}>{time}</Text>
                    <Text style={styles.name}>{dose.name}</Text>
                  </View>
                  <Text style={styles.muted}>{dose.doseText}</Text>
                  {dose.instructions != null && (
                    <Text style={styles.muted}>{dose.instructions}</Text>
                  )}
                  <View style={styles.status}>
                    <Icon
                      name={look.icon}
                      color={tokens.color[look.color]}
                      size={tokens.iconSizeSmall}
                    />
                    <Text style={[styles.statusText, { color: tokens.color[look.color] }]}>
                      {statusLabel}
                    </Text>
                  </View>
                </View>
                {isHighlighted && (
                  <Text accessibilityLiveRegion="polite" style={styles.muted}>
                    {t('today.fromReminder')}
                  </Text>
                )}
                {dose.status === 'pending' && (
                  <View style={styles.actions}>
                    <PrimaryButton
                      label={t('today.markTaken')}
                      icon="checkmark"
                      onPress={() => act(dose.id, 'taken')}
                      testID={`take-${dose.id}`}
                    />
                    <SecondaryButton
                      label={t('today.markSkipped')}
                      onPress={() => act(dose.id, 'skipped')}
                      testID={`skip-${dose.id}`}
                    />
                  </View>
                )}
                {tooLate === dose.id && (
                  <Text accessibilityLiveRegion="polite" style={styles.muted}>
                    {t('today.tooLate')}
                  </Text>
                )}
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
    card: { flexGrow: 1 },
    head: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: tokens.space.sm,
    },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    count: { ...tokens.type.label, color: tokens.color.inkMuted },
    empty: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
    row: { flexDirection: 'row', gap: tokens.space.md, paddingVertical: tokens.space.sm },
    divided: {
      paddingTop: tokens.space.md,
      borderTopWidth: 1,
      borderTopColor: tokens.color.divider,
    },
    highlighted: {
      marginHorizontal: -tokens.space.sm,
      paddingHorizontal: tokens.space.sm,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.nowSoft,
    },
    mark: { width: tokens.space.sm + tokens.space.xs, borderRadius: tokens.radius.pill },
    main: { flex: 1, gap: tokens.space.sm },
    summary: { gap: tokens.space.xs },
    titleRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      columnGap: tokens.space.md,
    },
    time: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    name: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    muted: {
      ...tokens.type.label,
      color: tokens.color.inkMuted,
      alignSelf: 'flex-start',
      textAlign: 'auto',
    },
    status: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.xs },
    statusText: { ...tokens.type.label, textAlign: 'auto' },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
  });
