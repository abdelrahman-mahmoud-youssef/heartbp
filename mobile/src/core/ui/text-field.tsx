import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { ltrLayout } from '@/core/i18n/isolate';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

type Props = Omit<TextInputProps, 'style' | 'accessibilityLabel'> & {
  label: string;
  hint?: string;
  error?: string;
  ltr?: boolean;
  size?: 'regular' | 'large';
};

export function TextField({
  label,
  hint,
  error,
  ltr = false,
  size = 'regular',
  onFocus,
  onBlur,
  ...input
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const tokens = useTokens();
  const [focused, setFocused] = useState(false);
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
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            styles.input,
            size === 'large' && styles.large,
            input.multiline === true && styles.multiline,
            focused && styles.focused,
            error != null && styles.inputError,
          ]}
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
    large: {
      ...tokens.type.title,
      minHeight: tokens.emergencyButtonHeight,
      paddingHorizontal: tokens.space.lg,
    },
    multiline: {
      minHeight: tokens.emergencyButtonHeight + tokens.space.lg,
      textAlignVertical: 'top',
    },
    focused: { borderColor: tokens.color.focus, ...tokens.elevation.raised },
    inputError: { borderColor: tokens.color.destructive },
    error: { ...tokens.type.label, color: tokens.color.destructive, textAlign: 'auto' },
  });
