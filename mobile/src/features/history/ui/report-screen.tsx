import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, Platform } from 'react-native';

import { toLanguage } from '@/core/i18n/language';
import { useThemedStyles } from '@/core/theme/theme-provider';
import type { Tokens } from '@/core/theme/tokens';
import { PrimaryButton } from '@/core/ui/primary-button';
import { Screen } from '@/core/ui/screen';
import { SecondaryButton } from '@/core/ui/secondary-button';
import {
  useDoseHistory,
  useMedicationList,
  useToday,
} from '@/features/medications/ui/use-medications';
import { useEvaluatedReadings } from '@/features/readings/ui/use-readings';

import { loadReportFonts, shareReport } from '../data/report-file';
import { reportPeriods, summarizeReport, type ReportPeriod } from '../domain/report';
import { reportHtml } from '../domain/report-html';
import { PeriodPicker } from './period-picker';

export function ReportScreen() {
  const { t, i18n } = useTranslation();
  const language = toLanguage(i18n.language);
  const styles = useThemedStyles(makeStyles);
  const [period, setPeriod] = useState<ReportPeriod>(30);
  const [state, setState] = useState<'idle' | 'creating' | 'failed'>('idle');
  const today = useToday();
  const { readings, targets } = useEvaluatedReadings();
  const { medications, schedules } = useMedicationList();
  const { data: doses } = useDoseHistory(today, period);
  const summary = summarizeReport({
    readings,
    targets,
    medications,
    schedules,
    doses,
    today,
    days: period,
  });

  const create = async () => {
    setState('creating');
    try {
      const html = reportHtml(summary, {
        language,
        t,
        createdAt: new Date(),
        fonts: await loadReportFonts(),
      });
      await shareReport(html, `heartbp-report-${today}.pdf`, t('report.shareTitle'));
      setState('idle');
    } catch {
      setState('failed');
    }
  };

  return (
    <Screen back testID="report-screen" sheet>
      <Text accessibilityRole="header" style={styles.title}>
        {t('report.title')}
      </Text>
      <Text style={styles.body}>
        {t(Platform.OS === 'web' ? 'report.explainWeb' : 'report.explain')}
      </Text>
      <PeriodPicker options={reportPeriods} value={period} onChange={setPeriod} />
      {summary.readings.length === 0 ? (
        <>
          <Text style={styles.body} testID="report-empty">
            {t('report.empty')}
          </Text>
          <SecondaryButton
            label={t('home.record')}
            icon="plus"
            onPress={() => router.push('/reading/new')}
            testID="report-record-reading"
          />
        </>
      ) : (
        <>
          <Text style={styles.body} testID="report-count">
            {t('history.readingCount', { count: summary.readings.length })}
          </Text>
          {state === 'creating' ? (
            <Text accessibilityLiveRegion="polite" style={styles.body} testID="report-creating">
              {t('report.creating')}
            </Text>
          ) : (
            <PrimaryButton
              label={t(Platform.OS === 'web' ? 'report.createWeb' : 'report.create')}
              onPress={() => void create()}
              testID="create-report"
            />
          )}
          {state === 'failed' && (
            <Text accessibilityLiveRegion="polite" style={styles.body} testID="report-failed">
              {t('report.failed')}
            </Text>
          )}
        </>
      )}
    </Screen>
  );
}

const makeStyles = (tokens: Tokens) =>
  StyleSheet.create({
    title: { ...tokens.type.title, color: tokens.color.ink, textAlign: 'auto' },
    body: { ...tokens.type.body, color: tokens.color.ink, textAlign: 'auto' },
  });
