import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { TextField } from '@/core/ui/text-field';
import { westernDigits } from '@/features/account/domain/sign-in-input';

import { isLocalDate, localDateOf } from '../domain/local-time';
import type { MedicationErrors } from '../domain/medication-input';
import { EVERY_DAY, includesWeekday, weekdayNumbers } from '../domain/weekdays';
import {
  useMedication,
  useReminderPermission,
  useSaveMedication,
  useStopMedication,
} from './use-medications';

const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

type FieldErrors = MedicationErrors & {
  timeAt?: number;
  timeFormat?: boolean;
  startDateFormat?: boolean;
  endDateFormat?: boolean;
};

export function MedicationFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const existing = useMedication(id);
  const save = useSaveMedication();
  const stop = useStopMedication();
  const { permission } = useReminderPermission();

  const [name, setName] = useState(existing?.name ?? '');
  const [doseText, setDoseText] = useState(existing?.doseText ?? '');
  const [instructions, setInstructions] = useState(existing?.instructions ?? '');
  const [times, setTimes] = useState<string[]>(
    existing?.schedules.map((s) => s.timeOfDay) ?? ['08:00'],
  );
  const [weekdays, setWeekdays] = useState(existing?.schedules[0]?.weekdays ?? EVERY_DAY);
  const [startDate, setStartDate] = useState(existing?.startDate ?? localDateOf(new Date()));
  const [endDate, setEndDate] = useState(existing?.endDate ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});

  const submit = () => {
    const normalizedTimes = times.map((time) => westernDigits(time).trim());
    const start = westernDigits(startDate).trim();
    const end = westernDigits(endDate).trim();
    const badTime = normalizedTimes.findIndex((time) => !TIME.test(time));
    const formatErrors: FieldErrors = {
      ...(badTime >= 0 && { timeAt: badTime, timeFormat: true }),
      ...(!isLocalDate(start) && { startDateFormat: true }),
      ...(end !== '' && !isLocalDate(end) && { endDateFormat: true }),
    };
    if (Object.keys(formatErrors).length > 0) {
      setErrors(formatErrors);
      return;
    }
    const result = save(id, {
      name,
      doseText,
      instructions,
      times: normalizedTimes,
      weekdays,
      startDate: start,
      endDate: end === '' ? null : end,
    });
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    if (permission?.notifications === 'undetermined') router.replace('/reminders');
    else router.back();
  };

  const message = (code: string | undefined) =>
    code == null ? undefined : t(`form.errors.${code as 'required'}`);

  return (
    <Screen testID="medication-form-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {id == null ? t('form.newTitle') : t('form.editTitle')}
      </Text>

      <TextField
        label={t('form.name')}
        value={name}
        onChangeText={setName}
        error={message(errors.name)}
      />
      <TextField
        label={t('form.doseText')}
        hint={t('form.doseTextHint')}
        value={doseText}
        onChangeText={setDoseText}
        error={message(errors.doseText)}
        multiline
      />
      <TextField
        label={t('form.instructions')}
        hint={t('form.instructionsHint')}
        value={instructions}
        onChangeText={setInstructions}
        error={message(errors.instructions)}
        multiline
      />

      <View style={styles.group}>
        <Text style={styles.groupLabel}>{t('form.times')}</Text>
        {times.map((time, index) => (
          <View key={index} style={styles.group}>
            <TextField
              label={t('form.timeLabel', { number: index + 1 })}
              hint={t('form.timeHint')}
              value={time}
              onChangeText={(value) =>
                setTimes((all) => all.map((v, i) => (i === index ? value : v)))
              }
              keyboardType="numbers-and-punctuation"
              error={
                errors.timeFormat && errors.timeAt === index
                  ? t('form.errors.timeInvalid')
                  : undefined
              }
              ltr
            />
            {times.length > 1 && (
              <SecondaryButton
                label={t('form.removeTime', { number: index + 1 })}
                onPress={() => setTimes((all) => all.filter((_, i) => i !== index))}
              />
            )}
          </View>
        ))}
        {errors.times != null && <Text style={styles.error}>{message(errors.times)}</Text>}
        <SecondaryButton
          label={t('form.addTime')}
          onPress={() => setTimes((all) => [...all, ''])}
        />
      </View>

      <View style={styles.group}>
        <Text style={styles.groupLabel}>{t('form.weekdays')}</Text>
        <View style={styles.days}>
          {weekdayNumbers.map((day) => {
            const checked = includesWeekday(weekdays, day);
            return (
              <Pressable
                key={day}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
                onPress={() => setWeekdays((mask) => mask ^ (1 << day))}
                style={({ pressed }) => [
                  styles.day,
                  checked && styles.dayChecked,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.dayText, checked && styles.dayTextChecked]}>
                  {t(`weekday.${day}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {errors.weekdays != null && (
          <Text style={styles.error}>{t('form.errors.weekdaysRequired')}</Text>
        )}
      </View>

      <TextField
        label={t('form.startDate')}
        hint={t('form.dateHint')}
        value={startDate}
        onChangeText={setStartDate}
        keyboardType="numbers-and-punctuation"
        error={errors.startDateFormat ? t('form.errors.dateInvalid') : undefined}
        ltr
      />
      <TextField
        label={t('form.endDate')}
        hint={t('form.dateHint')}
        value={endDate}
        onChangeText={setEndDate}
        keyboardType="numbers-and-punctuation"
        error={errors.endDateFormat ? t('form.errors.dateInvalid') : message(errors.endDate)}
        ltr
      />

      <PrimaryButton label={t('form.save')} onPress={submit} testID="save-medication" />
      {existing != null && existing.active && (
        <>
          <Text style={styles.hint}>{t('form.stopHint')}</Text>
          <SecondaryButton
            label={t('form.stop')}
            tone="destructive"
            onPress={() => {
              stop(existing.id);
              router.back();
            }}
          />
        </>
      )}
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    group: { gap: tokens.space.sm },
    groupLabel: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'auto' },
    days: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
    day: {
      minHeight: tokens.touchTarget,
      minWidth: tokens.touchTarget,
      justifyContent: 'center',
      paddingHorizontal: tokens.space.md,
      borderWidth: 2,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
    },
    dayChecked: { borderColor: tokens.color.primary, backgroundColor: tokens.color.primary },
    pressed: { opacity: tokens.pressedOpacity },
    dayText: { ...tokens.type.label, color: tokens.color.ink },
    dayTextChecked: { color: tokens.color.onPrimary },
    error: { ...tokens.type.label, color: tokens.color.destructive, textAlign: 'auto' },
    hint: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
