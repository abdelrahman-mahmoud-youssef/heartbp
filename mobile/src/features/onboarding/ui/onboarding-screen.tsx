import { Link } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useOnboarding } from '@/core/onboarding';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { EmergencyContactsScreen } from '@/features/emergency/ui/emergency-contacts-screen';
import { EmergencyNumberScreen } from '@/features/emergency/ui/emergency-number-screen';
import { RemindersScreen } from '@/features/medications/ui/reminders-screen';

const steps = ['number', 'contacts', 'reminders'] as const;
type Step = 'welcome' | (typeof steps)[number];

// Every step can be skipped, and every step carries the emergency button (heartbp-clinical-safety §4).
export function OnboardingScreen() {
  const { complete } = useOnboarding();
  const [step, setStep] = useState<Step>('welcome');
  const next = (current: (typeof steps)[number]) => {
    const following = steps[steps.indexOf(current) + 1];
    if (following == null) complete();
    else setStep(following);
  };

  switch (step) {
    case 'welcome':
      return <Welcome onStart={() => setStep('number')} onSkip={complete} />;
    case 'number':
      return <EmergencyNumberScreen onContinue={() => next('number')} />;
    case 'contacts':
      return <EmergencyContactsScreen onContinue={() => next('contacts')} />;
    case 'reminders':
      return <RemindersScreen onDone={() => next('reminders')} />;
  }
}

function Welcome({ onStart, onSkip }: { onStart: () => void; onSkip: () => void }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <Screen testID="onboarding-welcome">
      <Text accessibilityRole="header" style={styles.title}>
        {t('onboarding.welcomeTitle')}
      </Text>
      <Text style={styles.body}>{t('onboarding.welcomeBody')}</Text>
      <PrimaryButton label={t('onboarding.start')} onPress={onStart} testID="onboarding-start" />
      <SecondaryButton label={t('onboarding.skipAll')} onPress={onSkip} testID="onboarding-skip" />
      <Link href="/privacy" style={styles.link} testID="onboarding-privacy">
        {t('about.privacy')}
      </Link>
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    link: {
      ...tokens.type.label,
      color: tokens.color.ink,
      textDecorationLine: 'underline',
      textAlign: 'center',
      paddingVertical: tokens.space.sm,
      minHeight: tokens.touchTarget,
    },
  });
