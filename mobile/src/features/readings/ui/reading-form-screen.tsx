import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { formatDate, formatTime } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { ChoiceChips } from '@/core/ui/choice-chips';
import { Columns } from '@/core/ui/columns';
import { Notice } from '@/core/ui/notice';
import { PageHeader } from '@/core/ui/page-header';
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

// A reading the assistant proposed arrives prefilled; it is checked and saved like a typed one.
const digitsOnly = (value: string | undefined) =>
  value != null && /^\d{1,3}$/.test(value) ? value : '';

export function ReadingFormScreen() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const { recheckOf, ...prefill } = useLocalSearchParams<{
    recheckOf?: string;
    systolic?: string;
    diastolic?: string;
    pulse?: string;
  }>();
  const record = useRecordReading();
  const [draft, setDraft] = useState<ReadingDraft>(() => ({
    systolic: digitsOnly(prefill.systolic),
    diastolic: digitsOnly(prefill.diastolic),
    pulse: digitsOnly(prefill.pulse),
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

  const numbers = (
    <Columns spans={[1, 1, 1]}>
      <NumberField
        label={t('readings.form.systolicShort')}
        spokenLabel={t('readings.form.systolic')}
        unit={t('readings.mmhg')}
        value={draft.systolic}
        onChange={(systolic) => change({ systolic })}
        error={error('systolic')}
        testID="systolic"
      />
      <NumberField
        label={t('readings.form.diastolicShort')}
        spokenLabel={t('readings.form.diastolic')}
        unit={t('readings.mmhg')}
        value={draft.diastolic}
        onChange={(diastolic) => change({ diastolic })}
        error={error('diastolic')}
        testID="diastolic"
      />
      <NumberField
        label={t('readings.form.pulse')}
        spokenLabel={t('readings.form.pulse')}
        unit={t('readings.bpm')}
        value={draft.pulse}
        onChange={(pulse) => change({ pulse })}
        error={error('pulse')}
        testID="pulse"
      />
    </Columns>
  );

  return (
    <Screen back testID="reading-form-screen" size="full">
      <PageHeader title={t('readings.form.title')} />
      <Columns spans={[2, 1]} from="wide">
        <Card style={styles.form}>
          {numbers}
          <Columns spans={[1, 1]}>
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
          </Columns>
          {errors.measuredAt != null && <Text style={styles.error}>{error('measuredAt')}</Text>}
          <ChoiceChips<Arm>
            label={t('readings.form.arm')}
            options={arms}
            value={draft.arm}
            optionLabel={(arm) => t(`readings.form.${arm}`)}
            onSelect={(arm) => change({ arm: draft.arm === arm ? null : arm })}
            testID="arm"
          />
          <ChoiceChips<Position>
            label={t('readings.form.position')}
            options={positions}
            value={draft.position}
            optionLabel={(position) => t(`readings.form.${position}`)}
            onSelect={(position) =>
              change({ position: draft.position === position ? null : position })
            }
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
            <Notice tone="warning" text={t('clinical.entry.confirmBody')} testID="confirm-values">
              <Text accessibilityRole="header" style={styles.heading}>
                {t('clinical.entry.confirmTitle')}
              </Text>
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
            </Notice>
          )}
          <PrimaryButton
            label={t('readings.form.save')}
            icon="checkmark"
            onPress={() => save(false)}
            testID="save-reading"
          />
        </Card>
        <Card>
          <SecondaryButton
            label={t('readings.form.howToMeasure')}
            icon="information-circle-outline"
            onPress={() => router.push('/reading/guide')}
            testID="open-guide"
          />
          <SecondaryButton
            label={t('clinical.symptoms.open')}
            icon="medkit-outline"
            onPress={() => router.push('/symptoms')}
            testID="open-symptoms"
          />
        </Card>
      </Columns>
    </Screen>
  );
}

function NumberField({
  label,
  spokenLabel,
  unit,
  value,
  onChange,
  error,
  testID,
}: {
  label: string;
  spokenLabel: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  testID: string;
}) {
  const { t } = useTranslation();
  return (
    <TextField
      label={label}
      spokenLabel={t('readings.form.withUnit', { label: spokenLabel, unit })}
      suffix={unit}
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

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    form: { gap: tokens.space.lg },
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    error: { ...tokens.type.label, color: tokens.color.destructive, textAlign: 'auto' },
  });
