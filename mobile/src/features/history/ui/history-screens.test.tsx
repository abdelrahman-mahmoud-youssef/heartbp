import { fireEvent, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { createDataServices, type DataServices } from '@/core/data-services';
import type { Db } from '@/core/db/db';
import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';
import { ReminderNotifications } from '@/features/medications/data/reminder-notifications';
import { doseEvents } from '@/features/medications/data/tables';
import { localDateOf, toInstant } from '@/features/medications/domain/local-time';
import { validateMedication } from '@/features/medications/domain/medication-input';
import { EVERY_DAY } from '@/features/medications/domain/weekdays';
import { bpReadings, bpTargets } from '@/features/readings/data/tables';

import { createMigratedDb } from '../../../../test/create-test-db';
import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
import { DoseAdherenceCard } from './dose-adherence-card';
import { ReadingsScreen } from '@/features/readings/ui/readings-screen';

jest.mock('expo-sqlite', () => ({
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
}));
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'ar', regionCode: 'EG' }],
}));

const offlineSession = {
  request: async () => {
    throw new Error('not used');
  },
};

const reminderText = () => ({
  title: 'Medication reminder',
  body: 'It is time for your medication.',
  measureTitle: 'HeartBP reminder',
  measureBody: "Open the app for today's check.",
  channelName: 'channel',
  channelDescription: 'description',
});

async function setup() {
  const db: Db = await createMigratedDb();
  const data = createDataServices(db, offlineSession, new ReminderNotifications(reminderText));
  jest.spyOn(data.syncEngine, 'kick').mockImplementation(() => undefined);
  return { db, data };
}

function text(language: Language, key: string): string {
  const file: unknown = language === 'ar' ? ar : en;
  return key.split('.').reduce<any>((node, part) => node[part], file);
}

const DAY = 24 * 60 * 60_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY - 60_000);

function insertReading(db: Db, id: string, s: number, d: number, ago: number) {
  const at = daysAgo(ago);
  db.insert(bpReadings)
    .values({
      id,
      systolicMmhg: s,
      diastolicMmhg: d,
      pulseBpm: null,
      measuredAt: at,
      timeZone: 'Africa/Cairo',
      source: 'manual',
      createdAt: at,
      updatedAt: at,
    })
    .run();
}

function insertDose(
  db: Db,
  data: DataServices,
  id: string,
  status: 'taken' | 'missed',
  ago: number,
) {
  const medication =
    data.medications.listQuery().all()[0]?.id ??
    data.medications.create(
      (() => {
        const result = validateMedication({
          name: 'Amlodipine',
          doseText: '5 mg',
          instructions: '',
          times: ['09:00'],
          weekdays: EVERY_DAY,
          startDate: '2026-01-01',
          endDate: null,
        });
        if (!result.ok) throw new Error('invalid');
        return result.value;
      })(),
    );
  const local = `${localDateOf(daysAgo(ago))}T09:00`;
  db.insert(doseEvents)
    .values({
      id,
      medicationId: medication,
      scheduleId: 'schedule',
      scheduledLocal: local,
      scheduledAt: toInstant(local),
      status,
      createdAt: daysAgo(ago),
      updatedAt: daysAgo(ago),
    })
    .run();
}

afterEach(() => jest.restoreAllMocks());

describe.each(['ar', 'en'] as const)('in %s', (language) => {
  test('the week shows the average, a chart with the target line and each day', async () => {
    const { db, data } = await setup();
    insertReading(db, 'r1', 130, 84, 1);
    insertReading(db, 'r2', 140, 90, 2);
    insertReading(db, 'old', 170, 100, 12);
    const now = new Date();
    db.insert(bpTargets)
      .values({
        id: 'targets',
        systolicUpperMmhg: 135,
        diastolicUpperMmhg: 85,
        setBy: 'patient',
        effectiveFrom: now,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    await renderApp(<ReadingsScreen />, { language, data });

    expectAccessible('readings-screen');
    expect(screen.getByTestId('history-average')).toHaveTextContent(/135\/87/);
    const chart = screen.getByTestId('readings-chart');
    expect(chart.props.accessibilityLabel).toBe(
      text(language, 'history.chartLabel').replace('{{period}}', text(language, 'history.period7')),
    );
    expect(StyleSheet.flatten(chart.props.style).direction).toBe('ltr');
    expect(within(chart).getByTestId('target-line')).toBeOnTheScreen();
    expect(within(chart).getByTestId(`bar-${localDateOf(daysAgo(1))}`)).toBeOnTheScreen();
    expect(within(chart).queryByTestId(`bar-${localDateOf(daysAgo(12))}`)).toBeNull();
    expect(screen.getByTestId(`day-${localDateOf(daysAgo(2))}`).props.accessibilityLabel).toMatch(
      /140.*90/,
    );
  });

  test('switching to 30 days takes in the older readings', async () => {
    const { db, data } = await setup();
    insertReading(db, 'r1', 130, 80, 1);
    insertReading(db, 'old', 170, 100, 12);

    await renderApp(<ReadingsScreen />, { language, data });
    await fireEvent.press(screen.getByTestId('period-30'));

    expect(screen.getByTestId('period-30').props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByTestId('history-average')).toHaveTextContent(/150\/90/);
    expect(screen.getByTestId(`bar-${localDateOf(daysAgo(12))}`)).toBeOnTheScreen();
  });

  test('the adherence card counts the last week of doses and leaves older ones out', async () => {
    const { db, data } = await setup();
    insertDose(db, data, 'd1', 'taken', 1);
    insertDose(db, data, 'd2', 'missed', 2);
    insertDose(db, data, 'd3', 'taken', 20);

    await renderApp(<DoseAdherenceCard />, { language, data });

    expect(screen.getByTestId('history-adherence')).toHaveAccessibleName(
      text(language, 'history.adherence')
        .replace('{{taken}}', '1')
        .replace('{{skipped}}', '0')
        .replace('{{missed}}', '1'),
    );
  });

  test('with no readings in the period it says so and draws no chart', async () => {
    const { data } = await setup();

    await renderApp(<ReadingsScreen />, { language, data });

    expect(screen.getByText(text(language, 'history.noReadings'))).toBeOnTheScreen();
    expect(screen.queryByTestId('readings-chart')).toBeNull();
  });
});
