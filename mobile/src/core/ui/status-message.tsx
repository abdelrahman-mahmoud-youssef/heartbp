import { StyleSheet, Text } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { PrimaryButton } from './primary-button';
import { Screen } from './screen';

export function StatusMessage({
  title,
  hint,
  actionLabel,
  onAction,
  emergencyAction,
}: {
  title: string;
  hint?: string;
  actionLabel?: string;
  onAction?: () => void;
  emergencyAction?: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Screen emergencyAction={emergencyAction}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {hint != null && <Text style={styles.hint}>{hint}</Text>}
      {actionLabel != null && onAction != null && (
        <PrimaryButton label={actionLabel} onPress={onAction} />
      )}
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    hint: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
