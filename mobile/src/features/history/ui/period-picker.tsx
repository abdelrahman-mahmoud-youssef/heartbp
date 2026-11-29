import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

export function PeriodPicker<P extends 7 | 30 | 90>({
  options,
  value,
  onChange,
}: {
  options: readonly P[];
  value: P;
  onChange: (period: P) => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('history.period')}
      style={styles.options}
    >
      {options.map((option) => {
        const selected = option === value;
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(option)}
            testID={`period-${option}`}
            style={({ pressed }) => [
              styles.option,
              selected && styles.optionSelected,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
              {t(`history.period${option as 7 | 30 | 90}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    options: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
    option: {
      minHeight: tokens.touchTarget,
      minWidth: tokens.touchTarget,
      justifyContent: 'center',
      paddingHorizontal: tokens.space.md,
      borderWidth: 2,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
    },
    optionSelected: { borderColor: tokens.color.primary, backgroundColor: tokens.color.primary },
    optionText: { ...tokens.type.label, color: tokens.color.ink },
    optionTextSelected: { color: tokens.color.onPrimary },
    pressed: { opacity: tokens.pressedOpacity },
  });
