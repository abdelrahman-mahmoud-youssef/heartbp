import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatList, formatTime } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles, useTokens } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Icon } from '@/core/ui/icon';
import { Screen } from '@/core/ui/screen';

import { ReminderNotices } from './reminder-notices';
import { SyncStatus } from './sync-status';
import { useMedicationList } from './use-medications';

export function MedicationsScreen() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const tokens = useTokens();
  const { medications, schedules } = useMedicationList();

  return (
    <Screen testID="medications-screen">
      <Text accessibilityRole="header" style={styles.title}>
        {t('medications.title')}
      </Text>
      <SyncStatus />
      <ReminderNotices />

      {medications.length === 0 ? (
        <Text style={styles.body}>{t('medications.empty')}</Text>
      ) : (
        <View style={styles.list}>
          {medications.map((medication) => {
            const times = formatList(
              schedules
                .filter((s) => s.medicationId === medication.id)
                .map((s) => formatTime(s.timeOfDay, language)),
              language,
            );
            return (
              <Pressable
                key={medication.id}
                accessibilityRole="button"
                accessibilityLabel={t('medications.edit', { name: medication.name })}
                onPress={() =>
                  router.push({ pathname: '/medication/[id]', params: { id: medication.id } })
                }
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <View style={styles.rowText}>
                  <Text style={styles.name}>{medication.name}</Text>
                  <Text style={styles.dose}>{medication.doseText}</Text>
                  {times !== '' && (
                    <Text style={styles.meta}>{t('medications.times', { times })}</Text>
                  )}
                  <Text style={styles.meta}>
                    {medication.active ? t('medications.active') : t('medications.stopped')}
                  </Text>
                </View>
                <Icon name="chevron-forward" color={tokens.color.inkMuted} directional />
              </Pressable>
            );
          })}
        </View>
      )}

      <PrimaryButton
        label={t('medications.add')}
        onPress={() => router.push('/medication/new')}
        testID="add-medication"
      />
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.inkMuted, textAlign: 'auto' },
    list: { borderTopWidth: 1, borderColor: tokens.color.outline },
    row: {
      minHeight: tokens.touchTarget,
      flexDirection: 'row',
      alignItems: 'center',
      gap: tokens.space.sm,
      paddingVertical: tokens.space.md,
      borderBottomWidth: 1,
      borderColor: tokens.color.outline,
    },
    rowText: { flex: 1, gap: tokens.space.xs },
    pressed: { opacity: tokens.pressedOpacity },
    name: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    dose: { ...tokens.type.bodyLarge, color: tokens.color.ink, textAlign: 'auto' },
    meta: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
