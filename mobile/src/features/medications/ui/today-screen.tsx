import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatDate, formatTime } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';

import type { DoseStatus } from '../domain/medication';
import { SetupPrompts } from '@/features/emergency/ui/setup-prompts';
import { LatestReading } from '@/features/readings/ui/latest-reading';

import { ReminderNotices } from './reminder-notices';
import { SyncStatus } from './sync-status';
import { useMarkDose, useSlotDose, useToday, useTodayDoses } from './use-medications';

export function TodayScreen() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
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

  const act = (id: string, status: 'taken' | 'skipped') => {
    setTooLate(mark(id, status) ? undefined : id);
  };

  return (
    <Screen testID="today-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('today.title')}
      </Text>
      <SyncStatus />
      <ReminderNotices />
      <LatestReading />
      <SecondaryButton
        label={t('clinical.symptoms.open')}
        onPress={() => router.push('/symptoms')}
        testID="open-symptoms"
      />
      <SetupPrompts />

      {doses.length === 0 ? (
        <>
          <Text style={styles.body}>{t('today.empty')}</Text>
          <PrimaryButton
            label={t('medications.add')}
            onPress={() => router.push('/medication/new')}
          />
        </>
      ) : (
        <View style={styles.rail}>
          {doses.map((dose) => {
            const time = formatTime(dose.scheduledLocal.slice(11), language);
            const statusLabel = t(`today.status.${dose.status}`);
            const isHighlighted = `${dose.medicationId}|${dose.scheduledLocal}` === slot;
            return (
              <View
                key={dose.id}
                testID={`dose-${dose.id}`}
                style={[styles.row, isHighlighted && styles.rowHighlighted]}
              >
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
                    <Text style={styles.instructions}>
                      {formatDate(dose.scheduledLocal.slice(0, 10), language)}
                    </Text>
                  )}
                  <Text style={styles.time}>{time}</Text>
                  <Text style={styles.name}>{dose.name}</Text>
                  <Text style={styles.dose}>{dose.doseText}</Text>
                  {dose.instructions != null && (
                    <Text style={styles.instructions}>{dose.instructions}</Text>
                  )}
                  <Text style={[styles.status, statusStyle(styles, dose.status)]}>
                    {statusLabel}
                  </Text>
                </View>
                {isHighlighted && (
                  <Text accessibilityLiveRegion="polite" style={styles.instructions}>
                    {t('today.fromReminder')}
                  </Text>
                )}
                {dose.status === 'pending' && (
                  <View style={styles.actions}>
                    <SecondaryButton
                      label={t('today.markTaken')}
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
                  <Text accessibilityLiveRegion="polite" style={styles.instructions}>
                    {t('today.tooLate')}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

function statusStyle(styles: ReturnType<typeof makeStyles>, status: DoseStatus) {
  if (status === 'taken') return styles.statusTaken;
  if (status === 'missed') return styles.statusMissed;
  return undefined;
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.inkMuted, textAlign: 'auto' },
    rail: { borderStartWidth: 2, borderColor: tokens.color.outline, gap: tokens.space.lg },
    row: { gap: tokens.space.sm, paddingStart: tokens.space.md, paddingVertical: tokens.space.sm },
    rowHighlighted: { backgroundColor: tokens.color.nowSoft },
    summary: { gap: tokens.space.xs },
    time: {
      ...tokens.type.heading,
      color: tokens.color.nowMark,
      fontVariant: ['tabular-nums'],
      textAlign: 'auto',
    },
    name: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    dose: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    instructions: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
    status: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    statusTaken: { color: tokens.color.primary },
    statusMissed: { color: tokens.color.ink },
    actions: { gap: tokens.space.sm },
  });
