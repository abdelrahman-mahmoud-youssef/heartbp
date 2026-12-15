import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Screen } from '@/core/ui/screen';

const steps = ['step1', 'step2', 'step3', 'step4', 'step5'] as const;

// A reading screen with no primary action (heartbp-ui-design, Hierarchy).
export function MeasureGuideScreen() {
  const { t } = useTranslation();
  const styles = useThemedStyles(makeStyles);
  return (
    <Screen back testID="measure-guide-screen" sheet>
      <Text accessibilityRole="header" style={styles.title}>
        {t('clinical.guide.title')}
      </Text>
      <View style={styles.list}>
        {steps.map((step, index) => (
          <View key={step} style={styles.step}>
            <Text style={styles.number}>{index + 1}</Text>
            <Text style={styles.body}>{t(`clinical.guide.${step}`)}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.source}>{t('clinical.guide.source')}</Text>
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    list: { gap: tokens.space.md },
    step: { flexDirection: 'row', gap: tokens.space.sm },
    number: {
      ...tokens.type.heading,
      fontVariant: ['tabular-nums'],
      color: tokens.color.primary,
      minWidth: tokens.space.lg,
    },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto', flexShrink: 1 },
    source: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
