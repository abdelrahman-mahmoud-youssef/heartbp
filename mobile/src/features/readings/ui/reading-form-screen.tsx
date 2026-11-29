import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDate, formatTime } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { PickerField } from '@/core/ui/picker-field';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { TextField } from '@/core/ui/text-field';
import { localDateOf } from '@/features/medications/domain/local-time';

import { clinicalDefaults } from '../domain/clinical-data';
import { arms, positions, type Arm, type Position } from '../domain/reading';
import {
  validateReading,
  type ReadingDraft,
  type ReadingErrors,
  type ReadingField,
} from '../domain/reading-input';
import { useRecordReading } from './use-readings';

const pad = (n: number) => String(n).padStart(2, '0');

export function ReadingFormScreen() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const { recheckOf } = useLocalSearchParams<{ recheckOf?: string }>();
  const record = useRecordReading();
  const [draft, setDraft] = useState<ReadingDraft>(() => ({
    systolic: '',
    diastolic: '',
    pulse: '',
    measuredAt: new Date(),
    arm: null,
    position: null,
    note: '',
  }));
  const [errors, setErrors] = useState<ReadingErrors>({});
  const [toConfirm, setToConfirm] = useState<ReadingField[]>([]);
  const change = (patch: Partial<ReadingDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setToConfirm([]);
  };
  const error = (field: ReadingField) =>
    errors[field] == null ? undefined : t(`clinical.entry.${errors[field]}`);

  const save = (confirmed: boolean) => {
    const check = validateReading(draft, clinicalDefaults, new Date());
    if (!check.ok) {
      setErrors(check.errors);
      return;
    }
    setErrors({});
    if (check.confirm.length > 0 && !confirmed) {
      setToConfirm(check.confirm);
      return;
    }
    const { id, severe } = record(check.value);
    if (severe) {
      router.replace({
        pathname: '/reading/urgent',
        params: recheckOf == null ? { id } : { id, recheck: '1' },
      });
    } else if (recheckOf != null) {
      router.replace('/readings');
    } else {
      router.back();
    }
  };

  const at = draft.measuredAt;
  const withDate = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate(), at.getHours(), at.getMinutes());
  const withTime = (time: Date) =>
    new Date(at.getFullYear(), at.getMonth(), at.getDate(), time.getHours(), time.getMinutes());

  return (
    <Screen testID="reading-form-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('readings.form.title')}
      </Text>
      <SecondaryButton
        label={t('readings.form.howToMeasure')}
        onPress={() => router.push('/reading/guide')}
        testID="open-guide"
      />
      <SecondaryButton
        label={t('clinical.symptoms.open')}
        onPress={() => router.push('/symptoms')}
        testID="open-symptoms"
      />
      <NumberField
        label={t('readings.form.systolic')}
        unit={t('readings.mmhg')}
        value={draft.systolic}
        onChange={(systolic) => change({ systolic })}
        error={error('systolic')}
        testID="systolic"
      />
      <NumberField
        label={t('readings.form.diastolic')}
        unit={t('readings.mmhg')}
        value={draft.diastolic}
        onChange={(diastolic) => change({ diastolic })}
        error={error('diastolic')}
        testID="diastolic"
      />
      <NumberField
        label={t('readings.form.pulse')}
        unit={t('readings.bpm')}
        value={draft.pulse}
        onChange={(pulse) => change({ pulse })}
        error={error('pulse')}
        testID="pulse"
      />
      <PickerField
        label={t('readings.form.date')}
        value={at}
        displayValue={formatDate(localDateOf(at), language)}
        mode="date"
        onChange={(date) => change({ measuredAt: withDate(date) })}
        testID="reading-date"
      />
      <PickerField
        label={t('readings.form.time')}
        value={at}
        displayValue={formatTime(`${pad(at.getHours())}:${pad(at.getMinutes())}`, language)}
        mode="time"
        onChange={(time) => change({ measuredAt: withTime(time) })}
        testID="reading-time"
      />
      {errors.measuredAt != null && <Text style={styles.error}>{error('measuredAt')}</Text>}
      <Choice<Arm>
        label={t('readings.form.arm')}
        options={arms}
        value={draft.arm}
        optionLabel={(arm) => t(`readings.form.${arm}`)}
        onChange={(arm) => change({ arm })}
        testID="arm"
      />
      <Choice<Position>
        label={t('readings.form.position')}
        options={positions}
        value={draft.position}
        optionLabel={(position) => t(`readings.form.${position}`)}
        onChange={(position) => change({ position })}
        testID="position"
      />
      <TextField
        label={t('readings.form.note')}
        value={draft.note}
        onChangeText={(note) => change({ note })}
        multiline
        error={error('note')}
        testID="note"
      />

      {toConfirm.length > 0 && (
        <View style={styles.confirm} testID="confirm-values">
          <Text accessibilityRole="header" style={styles.heading}>
            {t('clinical.entry.confirmTitle')}
          </Text>
          <Text style={styles.body}>{t('clinical.entry.confirmBody')}</Text>
          <SecondaryButton
            label={t('clinical.entry.saveAnyway')}
            onPress={() => save(true)}
            testID="save-anyway"
          />
          <SecondaryButton
            label={t('clinical.entry.change')}
            onPress={() => setToConfirm([])}
            testID="change-values"
          />
        </View>
      )}
      <PrimaryButton
        label={t('readings.form.save')}
        onPress={() => save(false)}
        testID="save-reading"
      />
    </Screen>
  );
}

function NumberField({
  label,
  unit,
  value,
  onChange,
  error,
  testID,
}: {
  label: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  testID: string;
}) {
  const { t } = useTranslation();
  return (
    <TextField
      label={t('readings.form.withUnit', { label, unit })}
      value={value}
      onChangeText={onChange}
      keyboardType="number-pad"
      inputMode="numeric"
      maxLength={4}
      ltr
      error={error}
      testID={testID}
    />
  );
}

function Choice<T extends string>({
  label,
  options,
  value,
  optionLabel,
  onChange,
  testID,
}: {
  label: string;
  options: readonly T[];
  value: T | null;
  optionLabel: (option: T) => string;
  onChange: (value: T | null) => void;
  testID: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choice}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.options}>
        {options.map((option) => {
          const selected = option === value;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(selected ? null : option)}
              testID={`${testID}-${option}`}
              style={({ pressed }) => [
                styles.option,
                selected && styles.optionSelected,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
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
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    label: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'auto' },
    error: { ...tokens.type.label, color: tokens.color.destructive, textAlign: 'auto' },
    confirm: {
      gap: tokens.space.sm,
      padding: tokens.space.md,
      borderWidth: 2,
      borderColor: tokens.color.statusAbove,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
    },
    choice: { gap: tokens.space.xs },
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
