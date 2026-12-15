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

import { addDays, localDateOf, splitTime, timeOfDay } from '../domain/local-time';
import type { MedicationErrors } from '../domain/medication-input';
import { EVERY_DAY, includesWeekday, weekdayNumbers } from '../domain/weekdays';
import {
  useMedication,
  useReminderPermission,
  useSaveMedication,
  useStopMedication,
} from './use-medications';

const SUGGESTED_TIMES = ['08:00', '14:00', '20:00', '12:00'];

const timeValue = (time: string) => {
  const { hours, minutes } = splitTime(time);
  return new Date(2000, 0, 1, hours, minutes);
};

const dateValue = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export function MedicationFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const existing = useMedication(id);
  const save = useSaveMedication();
  const stop = useStopMedication();
  const { permission } = useReminderPermission();

  const [name, setName] = useState(existing?.name ?? '');
  const [doseText, setDoseText] = useState(existing?.doseText ?? '');
  const [instructions, setInstructions] = useState(existing?.instructions ?? '');
  const [times, setTimes] = useState<string[]>(
    existing?.schedules.map((s) => s.timeOfDay) ?? [SUGGESTED_TIMES[0]],
  );
  const [weekdays, setWeekdays] = useState(existing?.schedules[0]?.weekdays ?? EVERY_DAY);
  const [startDate, setStartDate] = useState(existing?.startDate ?? localDateOf(new Date()));
  const [endDate, setEndDate] = useState<string | null>(existing?.endDate ?? null);
  const [errors, setErrors] = useState<MedicationErrors>({});

  const submit = () => {
    const result = save(id, { name, doseText, instructions, times, weekdays, startDate, endDate });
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
    <Screen back testID="medication-form-screen" sheet>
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
            <PickerField
              label={t('form.timeLabel', { number: index + 1 })}
              value={timeValue(time)}
              displayValue={formatTime(time, language)}
              mode="time"
              onChange={(date) =>
                setTimes((all) =>
                  all.map((v, i) =>
                    i === index ? timeOfDay(date.getHours(), date.getMinutes()) : v,
                  ),
                )
              }
              testID={`time-${index}`}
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
          onPress={() =>
            setTimes((all) => [...all, SUGGESTED_TIMES.find((s) => !all.includes(s)) ?? '12:00'])
          }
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
                aria-checked={checked}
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

      <PickerField
        label={t('form.startDate')}
        value={dateValue(startDate)}
        displayValue={formatDate(startDate, language)}
        mode="date"
        onChange={(date) => setStartDate(localDateOf(date))}
        testID="start-date"
      />
      {errors.startDate != null && <Text style={styles.error}>{message(errors.startDate)}</Text>}

      {endDate == null ? (
        <SecondaryButton
          label={t('form.addEndDate')}
          onPress={() => setEndDate(addDays(startDate, 30))}
        />
      ) : (
        <View style={styles.group}>
          <PickerField
            label={t('form.endDate')}
            value={dateValue(endDate)}
            displayValue={formatDate(endDate, language)}
            mode="date"
            minimumDate={dateValue(startDate)}
            onChange={(date) => setEndDate(localDateOf(date))}
            testID="end-date"
          />
          {errors.endDate != null && <Text style={styles.error}>{message(errors.endDate)}</Text>}
          <SecondaryButton label={t('form.removeEndDate')} onPress={() => setEndDate(null)} />
        </View>
      )}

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
