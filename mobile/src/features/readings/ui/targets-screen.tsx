import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { TextField } from '@/core/ui/text-field';

import { clinicalDefaults } from '../domain/clinical-data';
import {
  emptyTargetsDraft,
  validateTargets,
  type TargetErrors,
  type TargetField,
  type TargetsDraft,
} from '../domain/target-input';
import { useClearTargets, useSetTargets, useTargets, type TargetsRow } from './use-readings';

const fields: readonly TargetField[] = [
  'systolicUpper',
  'systolicLower',
  'diastolicUpper',
  'diastolicLower',
  'pulseLower',
  'pulseUpper',
];

const text = (n: number | null) => (n == null ? '' : String(n));

function draftOf(targets: TargetsRow | null): TargetsDraft {
  if (targets == null) return emptyTargetsDraft;
  return {
    systolicUpper: text(targets.systolicUpperMmhg),
    systolicLower: text(targets.systolicLowerMmhg),
    diastolicUpper: text(targets.diastolicUpperMmhg),
    diastolicLower: text(targets.diastolicLowerMmhg),
    pulseLower: text(targets.pulseLowerBpm),
    pulseUpper: text(targets.pulseUpperBpm),
  };
}

// The form starts again from the stored targets whenever a different row becomes current.
export function TargetsScreen() {
  const targets = useTargets();
  const [saved, setSaved] = useState(false);
  return (
    <TargetsForm
      key={`${targets?.id ?? 'none'}-${targets?.setBy ?? ''}`}
      targets={targets}
      saved={saved}
      setSaved={setSaved}
    />
  );
}

function TargetsForm({
  targets,
  saved,
  setSaved,
}: {
  targets: TargetsRow | null;
  saved: boolean;
  setSaved: (saved: boolean) => void;
}) {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const setTargets = useSetTargets();
  const clearTargets = useClearTargets();
  const doctorSet = targets?.setBy === 'doctor';
  const [draft, setDraft] = useState<TargetsDraft>(() => draftOf(targets));
  const [errors, setErrors] = useState<TargetErrors>({});
  const [confirmingClear, setConfirmingClear] = useState(false);

  const save = () => {
    const result = validateTargets(draft, clinicalDefaults);
    if (!result.ok) {
      setErrors(result.errors);
      setSaved(false);
      return;
    }
    setErrors({});
    setTargets(result.value);
    setSaved(true);
  };

  const clear = () => {
    clearTargets();
    setDraft(emptyTargetsDraft);
    setConfirmingClear(false);
    setSaved(false);
  };

  return (
    <Screen back testID="targets-screen" sheet>
      <Text accessibilityRole="header" style={styles.title}>
        {t('clinical.targets.title')}
      </Text>
      <Text style={styles.body}>
        {doctorSet ? t('clinical.targets.doctorSet') : t('clinical.targets.explain')}
      </Text>
      {fields.map((field) => (
        <TextField
          key={field}
          label={t(`clinical.targets.${field}`)}
          value={draft[field]}
          onChangeText={(value) => {
            setDraft((current) => ({ ...current, [field]: value }));
            setSaved(false);
          }}
          keyboardType="number-pad"
          inputMode="numeric"
          maxLength={3}
          ltr
          editable={!doctorSet}
          error={errors[field] == null ? undefined : t(`clinical.targets.errors.${errors[field]}`)}
          testID={`target-${field}`}
        />
      ))}
      {saved && (
        <Text accessibilityLiveRegion="polite" style={styles.body} testID="targets-saved">
          {t('clinical.targets.saved')}
        </Text>
      )}
      {!doctorSet && (
        <>
          <PrimaryButton label={t('clinical.targets.save')} onPress={save} testID="save-targets" />
          {targets != null &&
            (confirmingClear ? (
              <View style={styles.confirm} testID="clear-targets-confirm">
                <Text style={styles.body}>{t('clinical.targets.clearQuestion')}</Text>
                <SecondaryButton
                  label={t('clinical.targets.clearYes')}
                  tone="destructive"
                  onPress={clear}
                  testID="clear-targets-yes"
                />
                <SecondaryButton
                  label={t('clinical.targets.keep')}
                  onPress={() => setConfirmingClear(false)}
                />
              </View>
            ) : (
              <SecondaryButton
                label={t('clinical.targets.clear')}
                tone="destructive"
                onPress={() => setConfirmingClear(true)}
                testID="clear-targets"
              />
            ))}
        </>
      )}
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    confirm: { gap: tokens.space.sm },
  });
