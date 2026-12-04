import { useState } from 'react';
import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { ltrLayout } from '@/core/i18n/isolate';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

type Props = Omit<TextInputProps, 'style' | 'accessibilityLabel'> & {
  label: string;
  spokenLabel?: string;
  hint?: string;
  error?: string;
  prefix?: string;
  suffix?: string;
  ltr?: boolean;
};

export function TextField({
  label,
  spokenLabel,
  hint,
  error,
  prefix,
  suffix,
  ltr = false,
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
      <View
        style={[
          styles.box,
          ltr && styles.ltr,
          input.multiline === true && styles.multiline,
          focused && styles.focused,
          error != null && styles.boxError,
        ]}
      >
        {prefix != null && (
          <Text aria-hidden style={styles.prefix}>
            {prefix}
          </Text>
        )}
        <TextInput
          {...input}
          accessibilityLabel={spokenLabel ?? label}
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
          style={[styles.input, suffix != null && styles.numeric]}
        />
        {suffix != null && (
          <Text aria-hidden style={styles.suffix}>
            {suffix}
          </Text>
        )}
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
    box: {
      minHeight: tokens.primaryButtonHeight,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.md,
      borderWidth: 2,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
    },
    ltr: ltrLayout,
    multiline: { minHeight: tokens.emergencyButtonHeight + tokens.space.lg, alignItems: 'stretch' },
    focused: { borderColor: tokens.color.focus, ...tokens.elevation.raised },
    boxError: { borderColor: tokens.color.destructive },
    input: {
      ...tokens.type.bodyLarge,
      flex: 1,
      minWidth: 0,
      alignSelf: 'stretch',
      paddingVertical: tokens.space.sm,
      color: tokens.color.ink,
      textAlignVertical: 'top',
    },
    numeric: { ...tokens.type.heading, textAlignVertical: 'center' },
    suffix: { ...tokens.type.label, color: tokens.color.inkMuted },
    prefix: { ...tokens.type.bodyLarge, color: tokens.color.inkMuted },
    error: { ...tokens.type.label, color: tokens.color.destructive, textAlign: 'auto' },
  });
