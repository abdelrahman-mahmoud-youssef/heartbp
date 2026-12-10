import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Asset } from 'expo-asset';
import { router } from 'expo-router';

import { createDataServices } from '@/core/data-services';
import type { Db } from '@/core/db/db';
import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import { ReminderNotifications } from '@/features/medications/data/reminder-notifications';
import { bpReadings } from '@/features/readings/data/tables';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakeFileSystem } from '../../../../test/fakes/expo-file-system';
import { fakePrint } from '../../../../test/fakes/expo-print';
import { fakeSharing } from '../../../../test/fakes/expo-sharing';
import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
import { ReadingsScreen } from '@/features/readings/ui/readings-screen';
import { ReportScreen } from './report-screen';

jest.mock('expo-sqlite', () => ({
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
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

const DAY = 24 * 60 * 60_000;

async function setup() {
  const db: Db = await createMigratedDb();
  const data = createDataServices(db, offlineSession, new ReminderNotifications(reminderText));
  jest.spyOn(data.syncEngine, 'kick').mockImplementation(() => undefined);
  return { db, data };
}

function insertReading(db: Db, id: string, daysAgo: number, note: string | null = null) {
  const at = new Date(Date.now() - daysAgo * DAY - 60_000);
  db.insert(bpReadings)
    .values({
      id,
      systolicMmhg: 132,
      diastolicMmhg: 84,
      pulseBpm: 70,
      measuredAt: at,
      timeZone: 'Africa/Cairo',
      source: 'manual',
      note,
      createdAt: at,
      updatedAt: at,
    })
    .run();
}

beforeEach(() => {
  fakeFileSystem.reset();
  fakePrint.reset();
  fakeSharing.reset();
  jest
    .spyOn(Asset, 'loadAsync')
    .mockResolvedValue([{ localUri: 'file:///cache/font.ttf', uri: 'font.ttf' } as Asset]);
});

afterEach(() => jest.restoreAllMocks());

describe.each([
  ['ar', ar],
  ['en', en],
] as const)('in %s', (language, text) => {
  test('with no readings in the period it explains why and offers no report', async () => {
    const { data } = await setup();

    await renderApp(<ReportScreen />, { language, data });

    expectAccessible('report-screen');
    expect(screen.getByTestId('period-30').props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByLabelText(text.history.period)).toBeOnTheScreen();
    expect(screen.getByTestId('report-empty')).toHaveTextContent(text.report.empty);
    expect(screen.queryByTestId('create-report')).toBeNull();
    expect(fakePrint.printed).toEqual([]);
  });

  test('creates the PDF in the app language, shares it, then deletes it', async () => {
    const { db, data } = await setup();
    insertReading(db, 'r1', 1, 'after <coffee>');
    insertReading(db, 'r2', 20);

    await renderApp(<ReportScreen />, { language, data });
    expectAccessible('report-screen');
    expect(screen.getByTestId('report-count')).toHaveTextContent(
      text.history.readingCount.replace('{{count}}', '2'),
    );

    await fireEvent.press(screen.getByRole('button', { name: text.report.create }));
    await waitFor(() => expect(fakeSharing.shared).toHaveLength(1));

    const [printed] = fakePrint.printed;
    expect(printed.html).toContain(
      language === 'ar' ? '<html lang="ar" dir="rtl">' : '<html lang="en" dir="ltr">',
    );
    expect(printed.html).toContain('after &lt;coffee&gt;');
    expect(printed).toMatchObject({ width: 595, height: 842 });
    const [shared] = fakeSharing.shared;
    expect(shared.url).toMatch(
      /^file:\/\/\/cache\/reports\/heartbp-report-\d{4}-\d{2}-\d{2}\.pdf$/,
    );
    expect(shared.existed).toBe(true);
    expect(shared.options).toMatchObject({ mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
    await waitFor(() => expect(fakeFileSystem.files.size).toBe(0));
    expect(fakeFileSystem.directories.size).toBe(0);
    expect(screen.getByTestId('create-report')).toBeOnTheScreen();
  });

  test('a shorter period counts only its readings, and a longer one brings them back', async () => {
    const { db, data } = await setup();
    insertReading(db, 'r1', 1);
    insertReading(db, 'r2', 20);
    insertReading(db, 'r3', 60);

    await renderApp(<ReportScreen />, { language, data });
    await fireEvent.press(screen.getByTestId('period-7'));
    expect(screen.getByTestId('report-count')).toHaveTextContent(
      text.history.readingCount.replace('{{count}}', '1'),
    );
    await fireEvent.press(screen.getByTestId('period-90'));
    expect(screen.getByTestId('report-count')).toHaveTextContent(
      text.history.readingCount.replace('{{count}}', '3'),
    );
  });

  test('when the PDF cannot be made it says so and nothing is left behind', async () => {
    const { db, data } = await setup();
    insertReading(db, 'r1', 1);
    fakePrint.fail = true;

    await renderApp(<ReportScreen />, { language, data });
    await fireEvent.press(screen.getByTestId('create-report'));

    expect(await screen.findByTestId('report-failed')).toHaveTextContent(text.report.failed);
    expect(fakeSharing.shared).toEqual([]);
    expect(fakeFileSystem.files.size).toBe(0);
    expect(screen.getByTestId('create-report')).toBeOnTheScreen();
  });

  test('History opens the report screen', async () => {
    const { data } = await setup();

    await renderApp(<ReadingsScreen />, { language, data });
    await fireEvent.press(screen.getByRole('button', { name: text.report.open }));

    expect(router.push).toHaveBeenCalledWith('/report');
  });
});
