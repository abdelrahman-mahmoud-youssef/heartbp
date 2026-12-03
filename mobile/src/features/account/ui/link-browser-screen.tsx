import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { errorMessage, type ErrorMessage } from '@/core/network/error-messages';
import { useDevice } from '@/core/providers';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { CheckboxRow } from '@/core/ui/checkbox-row';
import { ErrorNotice } from '@/core/ui/error-notice';
import { Icon } from '@/core/ui/icon';
import type { Interaction } from '@/core/ui/interaction';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { TextField } from '@/core/ui/text-field';

import { LanguageSwitch } from './language-switch';

const tabs = ['link', 'new'] as const;
type Tab = (typeof tabs)[number];

export function LinkBrowserScreen() {
  const { t } = useTranslation();
  const tokens = useTokens();
  const styles = useThemedStyles(makeStyles);
  const { joinAccount, startAccount } = useDevice();
  const [code, setCode] = useState('');
  const [tab, setTab] = useState<Tab>('link');
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ErrorMessage>();

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    try {
      await action();
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(false);
    }
  };

  return (
    <Screen testID="link-browser-screen">
      <View style={styles.head}>
        <View style={styles.brand}>
          <Icon name="heart-outline" color={tokens.color.accentInk} />
          <Text style={styles.brandText}>{t('nav.brand')}</Text>
        </View>
        <LanguageSwitch />
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        {t('link.browserTitle')}
      </Text>
      <View role="tablist" aria-label={t('link.browserTitle')} style={styles.tabs}>
        {tabs.map((key) => {
          const selected = key === tab;
          return (
            <Pressable
              key={key}
              role="tab"
              aria-selected={selected}
              accessibilityLabel={t(`link.tab.${key}`)}
              accessibilityState={{ selected }}
              onPress={() => {
                setFailure(undefined);
                setTab(key);
              }}
              testID={`tab-${key}`}
              style={({ pressed, hovered }: Interaction) => [
                styles.tab,
                hovered && !selected && styles.tabHovered,
                selected && styles.tabSelected,
                pressed && styles.pressed,
              ]}
            >
              <Icon
                name={key === 'link' ? 'log-in-outline' : 'person-add-outline'}
                color={selected ? tokens.color.ink : tokens.color.inkMuted}
              />
              <Text style={[styles.tabText, selected && styles.tabTextSelected]}>
                {t(`link.tab.${key}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {failure != null && <ErrorNotice message={failure} />}
      {tab === 'link' ? (
        <Card role="tabpanel">
          <Text style={styles.body}>{t('link.browserHint')}</Text>
          <TextField
            label={t('link.codeField')}
            hint={t('link.codeFieldHint')}
            value={code}
            onChangeText={setCode}
            onSubmitEditing={() => void run(() => joinAccount(code, keep))}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            ltr
            testID="browser-code"
          />
          <CheckboxRow
            label={t('link.keepLinked')}
            checked={keep}
            onToggle={() => setKeep((on) => !on)}
            testID="keep-linked"
          />
          <Text style={styles.hint}>{t('link.keepLinkedHint')}</Text>
          <PrimaryButton
            label={t('link.browserLink')}
            icon="link-outline"
            onPress={() => void run(() => joinAccount(code, keep))}
            testID="link-browser"
          />
        </Card>
      ) : (
        <Card role="tabpanel">
          <Text style={styles.body}>{t('link.newAccountHint')}</Text>
          <PrimaryButton
            label={t('link.newAccount')}
            icon="add"
            onPress={() => void run(startAccount)}
            testID="start-account"
          />
        </Card>
      )}
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    head: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: tokens.space.md,
    },
    brand: { flexDirection: 'row', alignItems: 'center', gap: tokens.space.sm },
    brandText: { ...tokens.type.heading, color: tokens.color.ink },
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    tabs: {
      flexDirection: 'row',
      padding: tokens.space.xs,
      borderRadius: tokens.radius.pill,
      backgroundColor: tokens.color.sunken,
    },
    tab: {
      flex: 1,
      minHeight: tokens.primaryButtonHeight,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: tokens.space.sm,
      paddingHorizontal: tokens.space.md,
      borderRadius: tokens.radius.pill,
    },
    tabHovered: { backgroundColor: tokens.color.divider },
    tabSelected: { backgroundColor: tokens.color.surface, ...tokens.elevation.raised },
    pressed: { opacity: tokens.pressedOpacity },
    tabText: {
      ...tokens.type.button,
      color: tokens.color.inkMuted,
      flexShrink: 1,
      textAlign: 'center',
    },
    tabTextSelected: { color: tokens.color.ink },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
    hint: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
