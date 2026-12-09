import { screen, within } from '@testing-library/react-native';

import { createDataServices } from '@/core/data-services';
import type { Db } from '@/core/db/db';
import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';
import { ReminderNotifications } from '@/features/medications/data/reminder-notifications';
import { bpReadings } from '@/features/readings/data/tables';

import { createMigratedDb } from '../../../../test/create-test-db';
import { renderApp } from '../../../../test/render-app';
import { InsightsCard } from './insights-card';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: jest.fn() }));
jest.mock('expo-sqlite', () => ({
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));

const strings = { ar, en };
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

function insertReading(db: Db, id: string, systolicMmhg: number, daysAgo: number, hour: number) {
  const today = new Date();
  const at = new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, hour, 0);
  db.insert(bpReadings)
    .values({
      id,
      systolicMmhg,
      diastolicMmhg: systolicMmhg - 50,
      pulseBpm: null,
      measuredAt: at,
      timeZone: 'Africa/Cairo',
      source: 'manual',
      createdAt: at,
      updatedAt: at,
    })
    .run();
}

afterEach(() => jest.restoreAllMocks());

describe.each(['ar', 'en'] as const)('in %s', (language: Language) => {
  const text = strings[language].clinical.insights;

  test('higher mornings are described and end with the doctor', async () => {
    const { db, data } = await setup();
    for (let i = 0; i < 5; i += 1) {
      insertReading(db, `m${i}`, 145, 1 + i * 4, 8);
      insertReading(db, `e${i}`, 130, 2 + i * 4, 20);
    }

    await renderApp(<InsightsCard />, { language, data });

    const row = await screen.findByTestId('insight-timeOfDay');
    expect(
      within(row).getByText(
        text.timeOfDay.morning
          .replace('{{morning}}', '⁦145/95⁩')
          .replace('{{evening}}', '⁦130/80⁩'),
      ),
    ).toBeOnTheScreen();
    expect(within(row).getByText(text.doctor)).toBeOnTheScreen();
  });

  test('without enough readings Today shows nothing', async () => {
    const { db, data } = await setup();
    insertReading(db, 'only', 140, 1, 8);

    await renderApp(<InsightsCard />, { language, data });

    expect(screen.queryByTestId('insights-card')).toBeNull();
  });

  test('without enough readings History says what is needed', async () => {
    const { db, data } = await setup();
    insertReading(db, 'only', 140, 1, 8);

    await renderApp(<InsightsCard showEmpty />, { language, data });

    expect(await screen.findByText(text.none)).toBeOnTheScreen();
  });
});
