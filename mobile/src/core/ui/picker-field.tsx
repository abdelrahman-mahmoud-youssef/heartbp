import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

import { SecondaryButton } from './secondary-button';

type Props = {
  label: string;
  value: Date;
  displayValue: string;
  mode: 'time' | 'date';
  onChange: (value: Date) => void;
  minimumDate?: Date;
  testID?: string;
};

// Android shows the system dialog; iOS shows an inline spinner, the one mode its locale handling suits.
export function PickerField({
  label,
  value,
  displayValue,
  mode,
  onChange,
  minimumDate,
  testID,
}: Props) {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);

  const press = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode,
        is24Hour: false,
        minimumDate,
        onChange: (event, date) => {
          if (event.type === 'set' && date != null) onChange(date);
        },
      });
    } else {
      setOpen((current) => !current);
    }
  };

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${displayValue}`}
        accessibilityHint={t('form.pickerHint')}
        onPress={press}
        testID={testID}
        style={({ pressed }) => [styles.value, pressed && styles.pressed]}
      >
        <Text style={styles.valueText}>{displayValue}</Text>
      </Pressable>
      {open && (
        <>
          <DateTimePicker
            value={value}
            mode={mode}
            display="spinner"
            locale={i18n.language === 'ar' ? 'ar-u-nu-latn' : 'en-US'}
            minimumDate={minimumDate}
            onChange={(_, date) => date != null && onChange(date)}
            testID={testID == null ? undefined : `${testID}-picker`}
          />
          <SecondaryButton label={t('form.done')} onPress={() => setOpen(false)} />
        </>
      )}
    </View>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    field: { gap: tokens.space.xs },
    label: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'auto' },
    value: {
      minHeight: tokens.primaryButtonHeight,
      justifyContent: 'center',
      paddingHorizontal: tokens.space.md,
      borderWidth: 2,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
    },
    pressed: { opacity: tokens.pressedOpacity },
    valueText: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
  });
