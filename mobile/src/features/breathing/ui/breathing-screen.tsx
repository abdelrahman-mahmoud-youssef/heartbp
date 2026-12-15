import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useReduceMotion } from '@/core/theme/reduce-motion';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { ChoiceChips } from '@/core/ui/choice-chips';
import { Notice } from '@/core/ui/notice';
import { PageHeader } from '@/core/ui/page-header';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { clinicalDefaults } from '@/features/readings/domain/clinical-data';

import { breathAt } from '../domain/breathing';

const pattern = clinicalDefaults.breathing;
const RESTING_SCALE = 0.55;
const TICK_MS = 250;

const clock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

export function BreathingScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReduceMotion();
  const [minutes, setMinutes] = useState(pattern.sessionMinutes[1]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [finished, setFinished] = useState(false);
  const scale = useSharedValue(RESTING_SCALE);
  const running = startedAt != null;
  const sessionMs = minutes * 60_000;
  const moment = breathAt(running ? now - startedAt : 0, pattern);

  useEffect(() => {
    if (startedAt == null) return;
    const id = setInterval(() => {
      const at = Date.now();
      if (at - startedAt >= sessionMs) {
        setStartedAt(null);
        setFinished(true);
      } else {
        setNow(at);
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [startedAt, sessionMs]);

  useEffect(() => {
    if (!running) {
      scale.value = withTiming(RESTING_SCALE);
      return;
    }
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
    const inhale = moment.phase === 'in';
    scale.value = withTiming(inhale ? 1 : RESTING_SCALE, {
      duration: (inhale ? pattern.inhaleSeconds : pattern.exhaleSeconds) * 1000,
      easing: Easing.inOut(Easing.sin),
    });
  }, [running, moment.phase, scale]);

  const circle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const start = () => {
    const at = Date.now();
    setFinished(false);
    setNow(at);
    setStartedAt(at);
  };

  const phaseLabel = t(moment.phase === 'in' ? 'breathing.in' : 'breathing.out');

  return (
    <Screen back testID="breathing-screen">
      <PageHeader title={t('breathing.title')} />
      <Text style={styles.body}>{t('clinical.breathing.intro')}</Text>
      <Notice tone="info" text={t('clinical.breathing.disclaimer')} />
      <Card style={styles.stage}>
        {running ? (
          <>
            <Text accessibilityLiveRegion="polite" style={styles.phase} testID="breathing-phase">
              {phaseLabel}
            </Text>
            {reduceMotion ? (
              <Text style={styles.countdown} testID="breathing-countdown">
                {moment.secondsLeft}
              </Text>
            ) : (
              <View style={styles.circleArea}>
                <Animated.View style={[styles.circle, circle]} testID="breathing-circle" />
              </View>
            )}
            <Text style={styles.remaining}>
              {t('breathing.remaining', { time: clock(sessionMs - (now - startedAt)) })}
            </Text>
            <SecondaryButton
              label={t('breathing.stop')}
              onPress={() => setStartedAt(null)}
              testID="breathing-stop"
            />
          </>
        ) : finished ? (
          <>
            <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.phase}>
              {t('breathing.done')}
            </Text>
            <PrimaryButton
              label={t('breathing.measureNow')}
              icon="pulse-outline"
              onPress={() => router.push('/reading/new')}
              testID="breathing-measure"
            />
            <SecondaryButton label={t('breathing.again')} onPress={start} />
          </>
        ) : (
          <>
            <ChoiceChips
              label={t('breathing.duration')}
              options={pattern.sessionMinutes}
              value={minutes}
              optionLabel={(option) => t('breathing.minutes', { count: option })}
              onSelect={setMinutes}
              testID="breathing-minutes"
              variant="segmented"
            />
            <PrimaryButton
              label={t('breathing.start')}
              icon="play"
              onPress={start}
              testID="breathing-start"
            />
          </>
        )}
      </Card>
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    stage: { alignItems: 'center', gap: tokens.space.lg, paddingVertical: tokens.space.xl },
    phase: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'center' },
    countdown: { ...tokens.type.display, color: tokens.color.ink, textAlign: 'center' },
    circleArea: {
      width: tokens.space.xxxl * 4,
      height: tokens.space.xxxl * 4,
      alignItems: 'center',
      justifyContent: 'center',
    },
    circle: {
      width: '100%',
      height: '100%',
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.accentSoft,
      borderWidth: tokens.space.sm,
      borderColor: tokens.color.accent,
    },
    remaining: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'center' },
  });
