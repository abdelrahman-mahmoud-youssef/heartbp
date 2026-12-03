import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { ltrLayout } from '@/core/i18n/isolate';

type Props = Omit<TextInputProps, 'style' | 'accessibilityLabel'> & {
  label: string;
  hint?: string;
  error?: string;
  ltr?: boolean;
};

export function TextField({ label, hint, error, ltr = false, ...input }: Props) {
  const styles = useThemedStyles(makeStyles);
  const tokens = useTokens();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {hint != null && <Text style={styles.hint}>{hint}</Text>}
      <View style={ltr && styles.ltr}>
        <TextInput
          {...input}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={tokens.color.inkMuted}
          style={[styles.input, error != null && styles.inputError]}
        />
      </View>
      {error != null && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      )}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    field: { gap: tokens.space.xs },
    label: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'auto' },
    hint: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
    ltr: ltrLayout,
    input: {
      ...tokens.type.bodyLarge,
      minHeight: tokens.primaryButtonHeight,
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.sm,
      borderWidth: 2,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
      color: tokens.color.ink,
    },
    inputError: { borderColor: tokens.color.destructive },
    error: { ...tokens.type.label, color: tokens.color.destructive, textAlign: 'auto' },
  });
