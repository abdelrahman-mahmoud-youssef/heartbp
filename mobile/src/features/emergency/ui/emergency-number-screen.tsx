import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { isolateLtr } from '@/core/i18n/isolate';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { TextField } from '@/core/ui/text-field';

import { confirmEmergencyNumber, readEmergencyNumber } from '../data/emergency-number';
import { normalizeEmergencyNumber } from '../domain/emergency-numbers';

export function EmergencyNumberScreen({ onContinue }: { onContinue?: () => void } = {}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const [current, setCurrent] = useState(() => readEmergencyNumber());
  const [text, setText] = useState(current.number ?? '');
  const [invalid, setInvalid] = useState(false);

  const confirm = () => {
    const number = normalizeEmergencyNumber(text);
    setInvalid(number == null);
    if (number == null) return;
    confirmEmergencyNumber(number);
    setCurrent(readEmergencyNumber());
    setText(number);
  };

  return (
    <Screen testID="emergency-number-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('emergencyNumber.title')}
      </Text>
      <Text style={styles.body}>{t('emergencyNumber.explain')}</Text>
      <Text style={styles.body}>
        {current.suggested == null
          ? t('emergencyNumber.noSuggestion')
          : t('emergencyNumber.suggested', { number: isolateLtr(current.suggested) })}
      </Text>
      <TextField
        label={t('emergencyNumber.label')}
        value={text}
        onChangeText={setText}
        keyboardType="phone-pad"
        ltr
        error={invalid ? t('emergencyNumber.invalid') : undefined}
        testID="emergency-number-input"
      />
      <Text accessibilityLiveRegion="polite" style={styles.status} testID="emergency-number-status">
        {current.confirmed && current.number != null
          ? t('emergencyNumber.confirmed', { number: isolateLtr(current.number) })
          : t('emergencyNumber.notConfirmed')}
      </Text>
      <PrimaryButton
        label={t('emergencyNumber.confirm')}
        onPress={confirm}
        testID="confirm-emergency-number"
      />
      {onContinue != null && (
        <SecondaryButton
          label={t('onboarding.continue')}
          onPress={onContinue}
          testID="onboarding-continue"
        />
      )}
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    status: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
