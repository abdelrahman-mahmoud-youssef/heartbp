import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import type { Interaction } from './interaction';

export function ChoiceChips<T extends string | number>({
  label,
  showLabel = true,
  options,
  value,
  optionLabel,
  onSelect,
  testID,
  variant = 'chips',
}: {
  label: string;
  showLabel?: boolean;
  options: readonly T[];
  value: T | null;
  optionLabel: (option: T) => string;
  onSelect: (option: T) => void;
  testID: string;
  variant?: 'chips' | 'segmented';
}) {
  const styles = useThemedStyles(makeStyles);
  const segmented = variant === 'segmented';
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.group}>
      {showLabel && <Text style={styles.label}>{label}</Text>}
      <View style={segmented ? styles.track : styles.options}>
        {options.map((option) => {
          const selected = option === value;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              aria-checked={selected}
              onPress={() => onSelect(option)}
              testID={`${testID}-${option}`}
              style={({ pressed, hovered }: Interaction) => [
                segmented ? styles.segment : styles.chip,
                hovered && !selected && (segmented ? styles.segmentHovered : styles.chipHovered),
                selected && (segmented ? styles.segmentSelected : styles.chipSelected),
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.text,
                  segmented && !selected && styles.segmentText,
                  selected && !segmented && styles.textSelected,
                ]}
              >
                {optionLabel(option)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    group: { gap: tokens.space.sm, alignItems: 'flex-start' },
    label: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'auto' },
    options: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
    chip: {
      minHeight: tokens.touchTarget,
      minWidth: tokens.touchTarget,
      justifyContent: 'center',
      paddingHorizontal: tokens.space.lg,
      borderWidth: 2,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.surface,
    },
    chipHovered: { borderColor: tokens.color.ink },
    chipSelected: { borderColor: tokens.color.primary, backgroundColor: tokens.color.primary },
    track: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      padding: tokens.space.xs,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.sunken,
    },
    segment: {
      flex: 1,
      minHeight: tokens.touchTarget,
      minWidth: tokens.touchTarget,
      justifyContent: 'center',
      paddingHorizontal: tokens.space.md,
      borderRadius: tokens.radius.pill,
    },
    segmentHovered: { backgroundColor: tokens.color.divider },
    segmentSelected: { backgroundColor: tokens.color.surface, ...tokens.elevation.raised },
    text: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'center' },
    segmentText: { color: tokens.color.inkMuted },
    textSelected: { color: tokens.color.onPrimary },
    pressed: { transform: [{ scale: 0.97 }] },
  });
