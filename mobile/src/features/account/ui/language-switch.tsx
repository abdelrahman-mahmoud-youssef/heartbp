import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { chooseLanguage } from '@/core/i18n/choose-language';
import { toLanguage, type Language } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';

const languages: readonly Language[] = ['ar', 'en'];

export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  const current = toLanguage(i18n.language);
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('language.label')}
      style={styles.group}
    >
      <Text style={styles.label}>{t('language.label')}</Text>
      <View style={styles.options}>
        {languages.map((language) => {
          const selected = language === current;
          return (
            <Pressable
              key={language}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => {
                if (!selected) chooseLanguage(language);
              }}
              testID={`language-${language}`}
              style={({ pressed }) => [
                styles.option,
                selected && styles.optionSelected,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.optionText, selected && styles.optionTextSelected]}>
                {t(`language.${language}`)}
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
    group: { gap: tokens.space.xs },
    label: { ...tokens.type.label, color: tokens.color.ink, textAlign: 'auto' },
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
