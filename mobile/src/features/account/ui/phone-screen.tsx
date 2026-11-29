import { getLocales } from 'expo-localization';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { isolateLtr } from '@/core/i18n/isolate';
import { ApiFailure } from '@/core/network/api-client';
import { errorMessage, type ErrorMessage } from '@/core/network/error-messages';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { ErrorNotice } from '@/core/ui/error-notice';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import { TextField } from '@/core/ui/text-field';

import { countryChoices, defaultCountry, regionName, type Country } from '../domain/countries';
import { validatePhone } from '../domain/sign-in-input';
import { LanguageSwitch } from './language-switch';
import { useAccountApi } from './use-account';

export function PhoneScreen() {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const api = useAccountApi();
  const [country, setCountry] = useState(() => defaultCountry(getLocales()[0]?.regionCode));
  const [choosing, setChoosing] = useState(false);
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string>();
  const [failure, setFailure] = useState<ErrorMessage>();
  const [sending, setSending] = useState(false);

  const label = (c: Country) => {
    const name = regionName(c.region, i18n.language);
    return c.callingCode == null
      ? t('signIn.countryOption', { name })
      : t('signIn.countryOptionWithCode', { name, code: isolateLtr(`+${c.callingCode}`) });
  };

  const submit = async () => {
    if (sending) return;
    const result = validatePhone(phone);
    if (!result.ok) {
      setPhoneError(
        t(result.error === 'required' ? 'signIn.phoneRequired' : 'signIn.phoneInvalid'),
      );
      return;
    }
    setPhoneError(undefined);
    setFailure(undefined);
    setSending(true);
    try {
      const { resendAfterSeconds } = await api.requestCode(result.phone, country.region);
      router.push({
        pathname: '/code',
        params: {
          phone: result.phone,
          region: country.region,
          resendAfter: String(resendAfterSeconds),
        },
      });
    } catch (error) {
      if (error instanceof ApiFailure && error.fields.phone != null) {
        setPhoneError(t('signIn.phoneInvalid'));
      } else {
        setFailure(errorMessage(error));
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen testID="phone-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('signIn.title')}
      </Text>
      <Text style={styles.body}>{t('signIn.intro')}</Text>

      <View style={styles.group}>
        <Text style={styles.label}>{t('signIn.countryLabel')}</Text>
        <Text style={styles.value}>{label(country)}</Text>
        <SecondaryButton
          label={t('signIn.changeCountry')}
          onPress={() => setChoosing((open) => !open)}
        />
      </View>

      {choosing && (
        <View accessibilityRole="radiogroup" style={styles.choices}>
          {countryChoices(country).map((c) => (
            <Pressable
              key={c.region}
              accessibilityRole="radio"
              accessibilityState={{ selected: c.region === country.region }}
              onPress={() => {
                setCountry(c);
                setChoosing(false);
              }}
              style={({ pressed }) => [
                styles.choice,
                c.region === country.region && styles.choiceSelected,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.choiceText}>{label(c)}</Text>
            </Pressable>
          ))}
        </View>
      )}

      <TextField
        label={t('signIn.phoneLabel')}
        hint={t('signIn.phoneHint')}
        error={phoneError}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        returnKeyType="send"
        onSubmitEditing={() => void submit()}
        ltr
      />

      {failure != null && <ErrorNotice message={failure} />}

      <PrimaryButton
        label={t('signIn.sendCode')}
        onPress={() => void submit()}
        testID="send-code"
      />
      <LanguageSwitch />
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.inkMuted, textAlign: 'auto' },
    group: { gap: tokens.space.xs },
    label: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'auto' },
    value: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    choices: {
      borderWidth: 1,
      borderColor: tokens.color.outline,
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.surface,
    },
    choice: {
      minHeight: tokens.touchTarget,
      justifyContent: 'center',
      paddingHorizontal: tokens.space.md,
      paddingVertical: tokens.space.sm,
      borderBottomWidth: 1,
      borderColor: tokens.color.outline,
    },
    choiceSelected: { backgroundColor: tokens.color.nowSoft },
    pressed: { opacity: tokens.pressedOpacity },
    choiceText: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
  });
