import { createElement, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { formatTime, westernDigits } from '@/core/i18n/format';
import { toLanguage, type Language } from '@/core/i18n/language';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

type Props = {
  label: string;
  value: Date;
  displayValue: string;
  mode: 'time' | 'date';
  onChange: (value: Date) => void;
  minimumDate?: Date;
  testID?: string;
};

type Option = { value: number; label: string };

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
const pad = (n: number) => String(n).padStart(2, '0');

// Browser date and time inputs follow the browser's locale, so 12-hour time and Western digits
// are not guaranteed there. Plain selects keep both, and each one is labelled for screen readers.
export function PickerField({ label, value, mode, onChange, minimumDate, testID }: Props) {
  const { i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const language = toLanguage(i18n.language);
  const change = (next: Date) =>
    onChange(minimumDate != null && next < minimumDate ? minimumDate : next);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        {mode === 'time' ? (
          <TimeSelects
            value={value}
            onChange={change}
            language={language}
            label={label}
            testID={testID}
          />
        ) : (
          <DateSelects
            value={value}
            onChange={change}
            language={language}
            label={label}
            testID={testID}
          />
        )}
      </View>
    </View>
  );
}

type PartProps = {
  value: Date;
  onChange: (value: Date) => void;
  language: Language;
  label: string;
  testID?: string;
};

function TimeSelects({ value, onChange, language, label, testID }: PartProps) {
  const { t } = useTranslation();
  const hours24 = value.getHours();
  const pm = hours24 >= 12;
  const hour12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const set = (hour: number, minute: number, afternoon: boolean) => {
    const next = new Date(value);
    next.setHours((hour % 12) + (afternoon ? 12 : 0), minute, 0, 0);
    onChange(next);
  };
  const [am, pmLabel] = [0, 12].map((h) =>
    formatTime(`${pad(h)}:00`, language).replace(/[\d:\s]/g, ''),
  );
  return (
    <>
      <Select
        label={`${label}: ${t('form.hour')}`}
        value={hour12}
        options={range(1, 12).map((h) => ({ value: h, label: String(h) }))}
        onChange={(h) => set(h, value.getMinutes(), pm)}
        testID={testID == null ? undefined : `${testID}-hour`}
      />
      <Select
        label={`${label}: ${t('form.minute')}`}
        value={value.getMinutes()}
        options={range(0, 59).map((m) => ({ value: m, label: pad(m) }))}
        onChange={(m) => set(hour12, m, pm)}
        testID={testID == null ? undefined : `${testID}-minute`}
      />
      <Select
        label={`${label}: ${t('form.period')}`}
        value={pm ? 1 : 0}
        options={[
          { value: 0, label: am },
          { value: 1, label: pmLabel },
        ]}
        onChange={(p) => set(hour12, value.getMinutes(), p === 1)}
        testID={testID == null ? undefined : `${testID}-period`}
      />
    </>
  );
}

function DateSelects({ value, onChange, language, label, testID }: PartProps) {
  const { t } = useTranslation();
  const year = value.getFullYear();
  const month = value.getMonth();
  const day = value.getDate();
  const thisYear = new Date().getFullYear();
  const years = range(Math.min(year, thisYear - 2), Math.max(year, thisYear + 2));
  const monthName = new Intl.DateTimeFormat(`${language}-u-nu-latn`, {
    month: 'long',
    timeZone: 'UTC',
  });
  const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
  const set = (y: number, m: number, d: number) => {
    const next = new Date(value);
    next.setFullYear(y, m, Math.min(d, daysIn(y, m)));
    onChange(next);
  };
  return (
    <>
      <Select
        label={`${label}: ${t('form.day')}`}
        value={day}
        options={range(1, daysIn(year, month)).map((d) => ({ value: d, label: String(d) }))}
        onChange={(d) => set(year, month, d)}
        testID={testID == null ? undefined : `${testID}-day`}
      />
      <Select
        label={`${label}: ${t('form.month')}`}
        value={month}
        options={range(0, 11).map((m) => ({
          value: m,
          label: westernDigits(monthName.format(Date.UTC(2000, m, 1))),
        }))}
        onChange={(m) => set(year, m, day)}
        testID={testID == null ? undefined : `${testID}-month`}
      />
      <Select
        label={`${label}: ${t('form.year')}`}
        value={year}
        options={years.map((y) => ({ value: y, label: String(y) }))}
        onChange={(y) => set(y, month, day)}
        testID={testID == null ? undefined : `${testID}-year`}
      />
    </>
  );
}

function Select({
  label,
  value,
  options,
  onChange,
  testID,
}: {
  label: string;
  value: number;
  options: Option[];
  onChange: (value: number) => void;
  testID?: string;
}) {
  const tokens = useTokens();
  return createElement(
    'select',
    {
      'aria-label': label,
      'data-testid': testID,
      value,
      onChange: (event: ChangeEvent<HTMLSelectElement>) => onChange(Number(event.target.value)),
      style: {
        minHeight: tokens.primaryButtonHeight,
        paddingInline: tokens.space.sm,
        fontSize: tokens.type.bodyLarge.fontSize,
        fontFamily: tokens.type.bodyLarge.fontFamily,
        color: tokens.color.ink,
        backgroundColor: tokens.color.surface,
        border: `2px solid ${tokens.color.outline}`,
        borderRadius: tokens.radius.control,
      },
    },
    options.map((o) => createElement('option', { key: o.value, value: o.value }, o.label)),
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    field: { gap: tokens.space.xs },
    label: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'auto' },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm },
  });
