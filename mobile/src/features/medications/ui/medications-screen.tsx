import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { formatList, formatTime } from '@/core/i18n/format';
import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { Card } from '@/core/ui/card';
import { FloatingActionButton } from '@/core/ui/floating-action-button';
import { Columns } from '@/core/ui/columns';
import { ListRow } from '@/core/ui/list-row';
import { PageHeader } from '@/core/ui/page-header';
import { Screen } from '@/core/ui/screen';
import { DoseAdherenceCard } from '@/features/history/ui/dose-adherence-card';

import { ReminderNotices } from './reminder-notices';
import { SyncStatus } from './sync-status';
import { TodayDoses } from './today-doses';
import { useMedicationList } from './use-medications';

export function MedicationsScreen() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const { medications, schedules } = useMedicationList();

  return (
    <Screen
      testID="medications-screen"
      size="full"
      floatingAction={
        <FloatingActionButton
          label={t('medications.add')}
          onPress={() => router.push('/medication/new')}
          testID="add-medication"
        />
      }
    >
      <PageHeader title={t('medications.title')}>
        <SyncStatus />
      </PageHeader>
      <ReminderNotices />
      <Columns spans={[6, 6]}>
        <TodayDoses />
        <Card style={styles.list}>
          <Text accessibilityRole="header" style={styles.heading}>
            {t('medications.listTitle')}
          </Text>
          {medications.length === 0 ? (
            <Text style={styles.body}>{t('medications.empty')}</Text>
          ) : (
            medications.map((medication) => {
              const times = formatList(
                schedules
                  .filter((s) => s.medicationId === medication.id)
                  .map((s) => formatTime(s.timeOfDay, language)),
                language,
              );
              const timesText = times === '' ? null : t('medications.times', { times });
              const state = medication.active ? t('medications.active') : t('medications.stopped');
              return (
                <ListRow
                  key={medication.id}
                  title={medication.name}
                  subtitle={medication.doseText}
                  icon="pill"
                  accessibilityHint={t('medications.edit', { name: medication.name })}
                  testID={`medication-${medication.id}`}
                  onPress={() =>
                    router.push({ pathname: '/medication/[id]', params: { id: medication.id } })
                  }
                >
                  {timesText != null && <Text style={styles.meta}>{timesText}</Text>}
                  <Text style={styles.meta}>{state}</Text>
                </ListRow>
              );
            })
          )}
        </Card>
      </Columns>
      <DoseAdherenceCard />
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    heading: { ...tokens.type.heading, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.bodyLarge, color: tokens.color.inkMuted, textAlign: 'auto' },
    list: { gap: tokens.space.sm },
    meta: { ...tokens.type.label, color: tokens.color.inkMuted, textAlign: 'auto' },
  });
