import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { SecondaryButton } from '@/core/ui/secondary-button';

import { useAssistantConsent, useAssistantStatus } from './use-assistant';

// Consent is withdrawn here at any time; the next message is answered without the patient's data.
export function AssistantSettingsCard() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const status = useAssistantStatus();
  const consent = useAssistantConsent();
  if (status.data == null || !status.data.available) return null;
  const on = status.data.consent;
  return (
    <Card testID="assistant-settings">
      <Text accessibilityRole="header" style={styles.heading}>
        {t('assistant.settingsTitle')}
      </Text>
      <Text style={styles.body}>{t(on ? 'assistant.dataOn' : 'assistant.dataOff')}</Text>
      <SecondaryButton
        label={t(on ? 'assistant.withdraw' : 'assistant.allow')}
        icon={on ? 'lock-closed-outline' : 'lock-open-outline'}
        disabled={consent.isPending}
        onPress={() => consent.mutate(!on)}
        testID="assistant-consent-toggle"
      />
    </Card>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
