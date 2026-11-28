import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { isolateLtr } from '@/core/i18n/isolate';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { EmergencyCallButton } from '@/core/ui/emergency-call-button';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { useEmergencyCall } from '@/features/emergency/ui/use-emergency-call';

import { clinicalDefaults } from '../domain/clinical-data';
import { ReadingValue } from './reading-display';
import { useAudit, useReading } from './use-readings';

type Step = 'symptoms' | 'wait' | 'stillHigh';

// The AHA crisis steps: any symptom calls now, none waits a minute and remeasures, still high contacts the doctor.
export function CrisisScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { id, recheck } = useLocalSearchParams<{ id: string; recheck?: string }>();
  const reading = useReading(id);
  const audit = useAudit();
  const logCall = useCallback(() => audit('call_launched', id ?? null), [audit, id]);
  const { emergency, call } = useEmergencyCall(logCall);
  const [step, setStep] = useState<Step>('symptoms');
  const [waitStartedAt, setWaitStartedAt] = useState<number | null>(null);
  const remaining = useCountdown(waitStartedAt, clinicalDefaults.severe.recheckWaitSeconds);
  const noSymptoms = () => {
    if (recheck === '1') {
      setStep('stillHigh');
    } else {
      setStep('wait');
      setWaitStartedAt(Date.now());
    }
  };

  const symptom = () => {
    try {
      audit('emergency_started', id ?? null);
    } catch {
      // Reaching the call matters more than its audit row.
    }
    router.push({ pathname: '/emergency', params: id == null ? {} : { reading: id } });
  };

  const callLabel =
    emergency.number == null
      ? t('clinical.crisis.callNoNumber')
      : t('clinical.crisis.call', { number: isolateLtr(emergency.number) });

  return (
    <Screen testID="crisis-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {step === 'stillHigh' ? t('clinical.crisis.stillHighTitle') : t('clinical.crisis.title')}
      </Text>
      {reading != null && <ReadingValue {...reading} />}

      {step === 'symptoms' && (
        <View style={styles.section} testID="crisis-symptoms">
          <Text accessibilityRole="header" style={styles.heading}>
            {t('clinical.crisis.question')}
          </Text>
          {clinicalDefaults.redFlags.map((flag) => (
            <Pressable
              key={flag}
              accessibilityRole="button"
              accessibilityHint={t('clinical.crisis.symptomHint')}
              onPress={symptom}
              testID={`symptom-${flag}`}
              style={({ pressed }) => [styles.symptom, pressed && styles.pressed]}
            >
              <Text style={styles.symptomText}>
                {t(`clinical.symptom.${flag}` as 'clinical.symptom.chest_pain')}
              </Text>
            </Pressable>
          ))}
          <SecondaryButton
            label={t('clinical.crisis.none')}
            onPress={noSymptoms}
            testID="no-symptoms"
          />
        </View>
      )}

      {step === 'wait' && (
        <View style={styles.section} testID="crisis-wait">
          <Text accessibilityRole="header" style={styles.heading}>
            {t('clinical.crisis.waitTitle')}
          </Text>
          <Text style={styles.body}>{t('clinical.crisis.waitBody')}</Text>
          {remaining > 0 ? (
            <Text style={styles.body} testID="crisis-countdown">
              {t('clinical.crisis.seconds', { seconds: remaining })}
            </Text>
          ) : (
            <PrimaryButton
              label={t('clinical.crisis.measureAgain')}
              onPress={() =>
                router.replace({ pathname: '/reading/new', params: { recheckOf: id } })
              }
              testID="measure-again"
            />
          )}
        </View>
      )}

      {step === 'stillHigh' && (
        <Text style={styles.heading} testID="crisis-still-high">
          {t('clinical.crisis.stillHighBody')}
        </Text>
      )}

      <EmergencyCallButton label={callLabel} onPress={call} testID="crisis-call" />
      <Text style={styles.source}>{t('clinical.crisis.source')}</Text>
    </Screen>
  );
}

function useCountdown(startedAt: number | null, seconds: number): number {
  const [now, setNow] = useState(() => Date.now());
  const elapsed = startedAt == null ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000));
  const remaining = Math.max(0, seconds - elapsed);
  const ticking = startedAt != null && remaining > 0;
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  return remaining;
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    source: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    section: { gap: tokens.space.sm },
    symptom: {
      minHeight: tokens.primaryButtonHeight,
      justifyContent: 'center',
      paddingHorizontal: tokens.space.md,
      borderWidth: 2,
      borderColor: tokens.color.statusSevere,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
    },
    symptomText: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    pressed: { opacity: tokens.pressedOpacity },
  });
