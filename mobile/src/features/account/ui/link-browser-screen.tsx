import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text } from 'react-native';

import { errorMessage, type ErrorMessage } from '@/core/network/error-messages';
import { useDevice } from '@/core/providers';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { ErrorNotice } from '@/core/ui/error-notice';
import { Icon } from '@/core/ui/icon';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { TextField } from '@/core/ui/text-field';

import { LanguageSwitch } from './language-switch';

export function LinkBrowserScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const { joinAccount } = useDevice();
  const [code, setCode] = useState('');
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ErrorMessage>();

  const link = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    try {
      await joinAccount(code, keep);
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(false);
    }
  };

  return (
    <Screen testID="link-browser-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('link.browserTitle')}
      </Text>
      <Text style={styles.body}>{t('link.browserHint')}</Text>
      <TextField
        label={t('link.codeField')}
        hint={t('link.codeFieldHint')}
        value={code}
        onChangeText={setCode}
        onSubmitEditing={() => void link()}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        ltr
        testID="browser-code"
      />
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: keep }}
        onPress={() => setKeep((on) => !on)}
        testID="keep-linked"
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
      >
        <Icon name={keep ? 'checkbox' : 'square-outline'} color={styles.toggleText.color} />
        <Text style={styles.toggleText}>{t('link.keepLinked')}</Text>
      </Pressable>
      <Text style={styles.hint}>{t('link.keepLinkedHint')}</Text>
      {failure != null && <ErrorNotice message={failure} />}
      <PrimaryButton
        label={t('link.browserLink')}
        onPress={() => void link()}
        testID="link-browser"
      />
      <LanguageSwitch />
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    hint: { ...tokens.type.body, color: tokens.color.inkMuted, textAlign: 'auto' },
    toggle: {
      minHeight: tokens.touchTarget,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.sm,
    },
    toggleText: { ...tokens.type.body, color: tokens.color.ink, flexShrink: 1, textAlign: 'auto' },
    pressed: { opacity: tokens.pressedOpacity },
  });
