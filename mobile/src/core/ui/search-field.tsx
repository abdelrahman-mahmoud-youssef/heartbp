import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { Icon } from './icon';

export function SearchField({
  label,
  hint,
  value,
  onChangeText,
  testID,
}: {
  label: string;
  hint?: string;
  value: string;
  onChangeText: (text: string) => void;
  testID?: string;
}) {
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, focused && styles.focused]}>
      <Icon name="magnify" color={tokens.color.inkMuted} />
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={hint}
        placeholder={label}
        placeholderTextColor={tokens.color.inkMuted}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCorrect={false}
        returnKeyType="search"
        inputMode="search"
        testID={testID}
        style={styles.input}
      />
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    field: {
      minHeight: tokens.primaryButtonHeight,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.md,
      borderWidth: 2,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.surface,
    },
    focused: { borderColor: tokens.color.focus },
    input: {
      ...tokens.type.body,
      flex: 1,
      minHeight: tokens.touchTarget,
      color: tokens.color.ink,
      textAlign: 'auto',
    },
  });
