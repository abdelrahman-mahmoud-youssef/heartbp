import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { isolateLtr } from '@/core/i18n/isolate';
import type { ErrorMessage } from '@/core/network/error-messages';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

export function ErrorNotice({ message }: { message: ErrorMessage }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <View accessibilityLiveRegion="polite" style={styles.box} testID="error-notice">
      <Text style={styles.text}>{t(message.key)}</Text>
      {message.requestId != null && (
        <Text style={styles.reference}>
          {t('apiErrors.reference', { requestId: isolateLtr(message.requestId) })}
        </Text>
      )}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    box: {
      gap: tokens.space.xs,
      padding: tokens.space.md,
      borderStartWidth: 4,
      borderColor: tokens.color.destructive,
      backgroundColor: tokens.color.surface,
    },
    text: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    reference: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
