import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { isolateLtr } from '@/core/i18n/isolate';
import type { ErrorMessage } from '@/core/network/error-messages';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Notice } from './notice';

export function ErrorNotice({ message }: { message: ErrorMessage }) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <Notice tone="error" text={t(message.key)} live testID="error-notice">
      {message.requestId != null && (
        <Text style={styles.reference}>
          {t('apiErrors.reference', { requestId: isolateLtr(message.requestId) })}
        </Text>
      )}
    </Notice>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    reference: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
