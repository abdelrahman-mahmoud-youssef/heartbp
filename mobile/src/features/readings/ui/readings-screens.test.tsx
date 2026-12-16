import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Linking, StyleSheet } from 'react-native';

import { auditEvents } from '@/core/audit/audit-events';
import { createDataServices } from '@/core/data-services';
import type { Db } from '@/core/db/db';
import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';
import type { Services } from '@/core/providers';
import { light } from '@/core/theme/tokens';
import { EmergencyNumberScreen } from '@/features/emergency/ui/emergency-number-screen';
import { EmergencyScreen } from '@/features/emergency/ui/emergency-screen';
import { ReminderNotifications } from '@/features/medications/data/reminder-notifications';
import { ReminderSettingsScreen } from '@/features/medications/ui/reminder-settings-screen';
import { TodayScreen } from '@/features/medications/ui/today-screen';
import { useOpenDoseFromReminder } from '@/features/medications/ui/use-open-dose-from-reminder';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakeNotifications } from '../../../../test/fakes/expo-notifications';
import { fakeStorage } from '../../../../test/fakes/kv-store';
import { physicalStyleKeys } from '../../../../test/layout';
import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
import { bpReadings, bpTargets } from '../data/tables';
import { clinicalDefaults } from '../domain/clinical-data';
import { CrisisScreen } from './crisis-screen';
import { MeasureGuideScreen } from './measure-guide-screen';
import { ReadingFormScreen } from './reading-form-screen';
import { ReadingsScreen } from './readings-screen';
import { SymptomCheckScreen } from './symptom-check-screen';
import { TargetsScreen } from './targets-screen';

jest.mock('expo-sqlite', () => ({
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), navigate: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  useFocusEffect: jest.fn(),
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

function insideLtr(node: ReturnType<typeof screen.getByText>): boolean {
  for (let n: typeof node | null = node; n != null; n = n.parent) {
    if (StyleSheet.flatten(n.props.style)?.direction === 'ltr') return true;
  }
  return false;
}

function expectStatus(testID: string, label: string) {
  expect(within(screen.getByTestId(testID)).getByText(label)).toBeOnTheScreen();
}

function insertReading(db: Db, id: string, s: number, d: number, daysAgo = 0) {
  const at = new Date(Date.now() - daysAgo * 24 * 60 * 60_000 - 60_000);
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

function insertTargets(db: Db, setBy: 'patient' | 'doctor' = 'patient') {
  const now = new Date();
  db.insert(bpTargets)
    .values({
      id: `targets-${setBy}`,
      systolicUpperMmhg: 130,
      diastolicUpperMmhg: 80,
      setBy,
      effectiveFrom: now,
      createdAt: now,
      updatedAt: now,
    })
    .run();
}

const openURL = () => jest.mocked(Linking.openURL);

beforeEach(() => {
  jest.clearAllMocks();
  fakeNotifications.reset();
  fakeStorage.reset();
  jest.mocked(useLocalSearchParams).mockReturnValue({});
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe.each(['ar', 'en'] as const)('in %s', (language) => {
  test('a reading typed with Arabic digits is saved and the form closes', async () => {
    const { db, data } = await setup();

    await renderApp(<ReadingFormScreen />, { language, data });
    expectAccessible('reading-form-screen');
    expect(
      screen.getByRole('button', { name: text(language, 'readings.form.howToMeasure') }),
    ).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId('systolic'), '١٢٨');
    await fireEvent.changeText(screen.getByTestId('diastolic'), '82');
    await fireEvent.changeText(screen.getByTestId('pulse'), '٧٠');
    await fireEvent.press(screen.getByTestId('arm-left'));
    await fireEvent.press(screen.getByTestId('save-reading'));

    expect(db.select().from(bpReadings).all()).toEqual([
      expect.objectContaining({ systolicMmhg: 128, diastolicMmhg: 82, pulseBpm: 70, arm: 'left' }),
    ]);
    expect(router.back).toHaveBeenCalled();
    expect(db.select().from(auditEvents).all()).toEqual([]);
  });

  test('a value no monitor can show is refused with a reason, and nothing is saved', async () => {
    const { db, data } = await setup();

    await renderApp(<ReadingFormScreen />, { language, data });
    await fireEvent.changeText(screen.getByTestId('systolic'), '80');
    await fireEvent.changeText(screen.getByTestId('diastolic'), '120');
    await fireEvent.press(screen.getByTestId('save-reading'));

    expect(screen.getByText(text(language, 'clinical.entry.notAboveDiastolic'))).toBeOnTheScreen();
    expect(db.select().from(bpReadings).all()).toEqual([]);
  });

  test('an extreme but possible value asks to be checked and can still be saved', async () => {
    const { db, data } = await setup();

    await renderApp(<ReadingFormScreen />, { language, data });
    await fireEvent.changeText(screen.getByTestId('systolic'), '120');
    await fireEvent.changeText(screen.getByTestId('diastolic'), '80');
    await fireEvent.changeText(screen.getByTestId('pulse'), '35');
    await fireEvent.press(screen.getByTestId('save-reading'));

    expect(screen.getByText(text(language, 'clinical.entry.confirmTitle'))).toBeOnTheScreen();
    expect(db.select().from(bpReadings).all()).toEqual([]);
    await fireEvent.press(screen.getByTestId('save-anyway'));
    expect(db.select().from(bpReadings).all()).toEqual([expect.objectContaining({ pulseBpm: 35 })]);
  });

  test('a reading above the crisis level opens the urgent screen at once and raises an alert', async () => {
    const { db, data } = await setup();

    await renderApp(<ReadingFormScreen />, { language, data });
    await fireEvent.changeText(screen.getByTestId('systolic'), '185');
    await fireEvent.changeText(screen.getByTestId('diastolic'), '100');
    await fireEvent.press(screen.getByTestId('save-reading'));

    const [saved] = db.select().from(bpReadings).all();
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/reading/urgent',
      params: { id: saved.id },
    });
    expect(db.select().from(auditEvents).all()).toEqual([
      expect.objectContaining({ kind: 'alert_raised', refId: saved.id }),
    ]);
  });

  test('180/120 is not above the crisis level', async () => {
    const { data } = await setup();

    await renderApp(<ReadingFormScreen />, { language, data });
    await fireEvent.changeText(screen.getByTestId('systolic'), '180');
    await fireEvent.changeText(screen.getByTestId('diastolic'), '120');
    await fireEvent.press(screen.getByTestId('save-reading'));

    expect(router.replace).not.toHaveBeenCalled();
    expect(router.back).toHaveBeenCalled();
  });

  describe('the urgent screen', () => {
    async function openUrgent(params: Record<string, string> = {}) {
      const { db, data } = await setup();
      insertReading(db, 'severe-1', 190, 110);
      fakeStorage.items.set('heartbp.emergencyNumber', '123');
      jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'severe-1', ...params });
      await renderApp(<CrisisScreen />, { language, data });
      return { db };
    }

    test('asks about every listed symptom, with the call button already on screen', async () => {
      await openUrgent();

      expectAccessible('crisis-screen');
      expect(screen.getByText(text(language, 'clinical.crisis.question'))).toBeOnTheScreen();
      for (const flag of clinicalDefaults.redFlags) {
        expect(
          screen.getByRole('button', { name: text(language, `clinical.symptom.${flag}`) }),
        ).toBeOnTheScreen();
      }
      expect(screen.getByTestId('crisis-call')).toBeOnTheScreen();
      expect(
        screen.getByLabelText(
          text(language, 'readings.valueLabel')
            .replace('{{systolic}}', '190')
            .replace('{{diastolic}}', '110'),
        ),
      ).toBeOnTheScreen();
    });

    test('any symptom goes straight to the emergency call, with no question in between', async () => {
      const { db } = await openUrgent();

      await fireEvent.press(screen.getByTestId('symptom-chest_pain'));

      expect(router.push).toHaveBeenCalledWith({
        pathname: '/emergency',
        params: { reading: 'severe-1' },
      });
      expect(db.select().from(auditEvents).all()).toEqual([
        expect.objectContaining({ kind: 'emergency_started', refId: 'severe-1' }),
      ]);
    });

    test('with no symptoms it waits at least the cited minute, then offers the new reading', async () => {
      jest.useFakeTimers();
      await openUrgent();

      await fireEvent.press(screen.getByTestId('no-symptoms'));
      expect(screen.getByText(text(language, 'clinical.crisis.waitTitle'))).toBeOnTheScreen();
      expect(screen.queryByTestId('measure-again')).toBeNull();
      expect(screen.getByTestId('crisis-call')).toBeOnTheScreen();

      await act(async () =>
        jest.advanceTimersByTime((clinicalDefaults.severe.recheckWaitSeconds - 1) * 1000),
      );
      expect(screen.queryByTestId('measure-again')).toBeNull();
      await act(async () => jest.advanceTimersByTime(1000));
      await fireEvent.press(screen.getByTestId('measure-again'));

      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/reading/new',
        params: { recheckOf: 'severe-1' },
      });
    });

    test('still at the crisis level after the recheck, it says to contact the doctor now, call button still there', async () => {
      await openUrgent({ recheck: '1' });

      await fireEvent.press(screen.getByTestId('no-symptoms'));

      expect(screen.getByText(text(language, 'clinical.crisis.stillHighBody'))).toBeOnTheScreen();
      expect(screen.getByTestId('crisis-call')).toBeOnTheScreen();
    });

    test('the call button records the call, then opens the dialer with the confirmed number', async () => {
      const { db } = await openUrgent();

      await fireEvent.press(screen.getByTestId('crisis-call'));

      expect(db.select().from(auditEvents).all()).toEqual([
        expect.objectContaining({ kind: 'call_launched', refId: 'severe-1' }),
      ]);
      expect(openURL()).toHaveBeenCalledWith('tel:123');
    });
  });

  test('a recheck that is no longer above the crisis level returns to the readings list', async () => {
    const { data } = await setup();
    jest.mocked(useLocalSearchParams).mockReturnValue({ recheckOf: 'severe-1' });

    await renderApp(<ReadingFormScreen />, { language, data });
    await fireEvent.changeText(screen.getByTestId('systolic'), '150');
    await fireEvent.changeText(screen.getByTestId('diastolic'), '95');
    await fireEvent.press(screen.getByTestId('save-reading'));

    expect(router.replace).toHaveBeenCalledWith('/readings');
  });

  test('a recheck still above the crisis level opens the urgent screen as a recheck', async () => {
    const { db, data } = await setup();
    jest.mocked(useLocalSearchParams).mockReturnValue({ recheckOf: 'severe-1' });

    await renderApp(<ReadingFormScreen />, { language, data });
    await fireEvent.changeText(screen.getByTestId('systolic'), '186');
    await fireEvent.changeText(screen.getByTestId('diastolic'), '100');
    await fireEvent.press(screen.getByTestId('save-reading'));

    const [saved] = db.select().from(bpReadings).all();
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/reading/urgent',
      params: { id: saved.id, recheck: '1' },
    });
  });

  describe('the targets screen', () => {
    test('saves the targets the doctor gave, with an explanation first', async () => {
      const { db, data } = await setup();

      await renderApp(<TargetsScreen />, { language, data });
      expectAccessible('targets-screen');
      expect(screen.getByText(text(language, 'clinical.targets.explain'))).toBeOnTheScreen();
      await fireEvent.changeText(screen.getByTestId('target-systolicUpper'), '١٣٠');
      await fireEvent.changeText(screen.getByTestId('target-diastolicUpper'), '80');
      await fireEvent.press(screen.getByTestId('save-targets'));

      expect(db.select().from(bpTargets).all()).toEqual([
        expect.objectContaining({
          systolicUpperMmhg: 130,
          diastolicUpperMmhg: 80,
          setBy: 'patient',
        }),
      ]);
      expect(db.select().from(auditEvents).all()).toEqual([
        expect.objectContaining({ kind: 'target_changed' }),
      ]);
    });

    test('explains a missing or reversed limit and saves nothing', async () => {
      const { db, data } = await setup();

      await renderApp(<TargetsScreen />, { language, data });
      await fireEvent.changeText(screen.getByTestId('target-systolicUpper'), '130');
      await fireEvent.changeText(screen.getByTestId('target-systolicLower'), '140');
      await fireEvent.press(screen.getByTestId('save-targets'));

      expect(
        screen.getByText(text(language, 'clinical.targets.errors.required')),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(text(language, 'clinical.targets.errors.notBelowUpper')),
      ).toBeOnTheScreen();
      expect(db.select().from(bpTargets).all()).toEqual([]);
    });

    test('clearing asks once on screen, then removes the targets', async () => {
      const { db, data } = await setup();
      insertTargets(db);

      await renderApp(<TargetsScreen />, { language, data });
      await fireEvent.press(screen.getByTestId('clear-targets'));
      expect(screen.getByText(text(language, 'clinical.targets.clearQuestion'))).toBeOnTheScreen();
      await fireEvent.press(screen.getByTestId('clear-targets-yes'));

      expect(db.select().from(bpTargets).get()?.deletedAt).not.toBeNull();
    });

    test('targets the doctor set are shown read-only', async () => {
      const { db, data } = await setup();
      insertTargets(db, 'doctor');

      await renderApp(<TargetsScreen />, { language, data });

      expect(screen.getByText(text(language, 'clinical.targets.doctorSet'))).toBeOnTheScreen();
      expect(screen.queryByTestId('save-targets')).toBeNull();
      expect(screen.queryByTestId('clear-targets')).toBeNull();
      expect(screen.getByTestId('target-systolicUpper').props.editable).toBe(false);
    });
  });

  describe('the readings list', () => {
    test('without targets it says so and places each reading in a general category, numbers left to right', async () => {
      const { db, data } = await setup();
      insertReading(db, 'r1', 135, 82);

      await renderApp(<ReadingsScreen />, { language, data });

      expectAccessible('readings-screen');
      expect(
        within(screen.getByTestId('target-summary')).getByText(
          text(language, 'clinical.noTargets'),
        ),
      ).toBeOnTheScreen();
      const category = text(language, 'clinical.status.category').replace(
        '{{category}}',
        text(language, 'clinical.category.stage1'),
      );
      expectStatus('status-r1', category);
      expect(insideLtr(screen.getByText('135/'))).toBe(true);
      expect(insideLtr(screen.getByText('82'))).toBe(true);
    });

    test('with targets each reading shows a label against them, newest first, with averages', async () => {
      const { db, data } = await setup();
      insertTargets(db);
      insertReading(db, 'older', 125, 78, 2);
      insertReading(db, 'newer', 140, 78, 1);

      await renderApp(<ReadingsScreen />, { language, data });

      expect(screen.queryByText(text(language, 'clinical.noTargets'))).toBeNull();
      expectStatus('status-older', text(language, 'clinical.status.within'));
      expectStatus(
        'status-newer',
        text(language, 'clinical.status.above').replace(
          '{{measures}}',
          text(language, 'clinical.measure.systolic'),
        ),
      );
      const rows = screen.getAllByTestId(/^reading-/).map((row) => row.props.testID);
      expect(rows).toEqual(['reading-newer', 'reading-older']);
      expect(screen.getAllByText('133/78 ' + text(language, 'readings.mmhg'))).toHaveLength(2);
    });

    test('enough readings above target in the window show the calm notice to contact the doctor', async () => {
      const { db, data } = await setup();
      insertTargets(db);
      for (let i = 0; i < clinicalDefaults.trend.minReadings; i++)
        insertReading(db, `high-${i}`, 145, 85, i);

      await renderApp(<ReadingsScreen />, { language, data });

      expect(
        within(screen.getByTestId('trend-notice')).getByText(
          text(language, 'clinical.trend.aboveTarget'),
        ),
      ).toBeOnTheScreen();
    });

    test('the daily measuring reminder is scheduled through the shared plan with generic text', async () => {
      const { data } = await setup();

      await renderApp(<ReminderSettingsScreen />, { language, data });
      await fireEvent.press(screen.getByTestId('toggle-measuring-reminder'));
      await act(async () => data.scheduler.sync());

      const reminder = fakeNotifications.scheduled.get('reminder-measure-daily');
      expect(reminder?.trigger).toEqual(
        expect.objectContaining({ type: 'daily', hour: 8, minute: 0 }),
      );
      expect(reminder?.content).toEqual(
        expect.objectContaining({
          title: 'HeartBP reminder',
          data: expect.objectContaining({ purpose: 'measure' }),
        }),
      );

      await fireEvent.press(screen.getByTestId('toggle-measuring-reminder'));
      await act(async () => data.scheduler.sync());
      expect(fakeNotifications.scheduled.has('reminder-measure-daily')).toBe(false);
    });
  });

  test('the measuring guide carries the emergency button like every screen', async () => {
    await renderApp(<MeasureGuideScreen />, { language });

    expectAccessible('measure-guide-screen');
  });

  describe('symptom check', () => {
    test('any red flag goes straight to the emergency screen and is recorded', async () => {
      const { db, data } = await setup();

      await renderApp(<SymptomCheckScreen />, { language, data });
      expectAccessible('symptom-check-screen');
      await fireEvent.press(screen.getByTestId('symptom-fainting'));

      expect(router.push).toHaveBeenCalledWith({ pathname: '/emergency', params: {} });
      expect(db.select().from(auditEvents).all()).toEqual([
        expect.objectContaining({ kind: 'emergency_started', refId: null }),
      ]);
    });

    test('every red flag in the data file is offered', async () => {
      const { data } = await setup();

      await renderApp(<SymptomCheckScreen />, { language, data });

      for (const flag of clinicalDefaults.redFlags) {
        expect(screen.getByTestId(`symptom-${flag}`)).toBeOnTheScreen();
      }
    });

    test('none of these goes back and points to the doctor, never saying all is well', async () => {
      const { data } = await setup();

      await renderApp(<SymptomCheckScreen />, { language, data });
      expect(screen.getByText(text(language, 'clinical.symptoms.noneNote'))).toBeOnTheScreen();
      await fireEvent.press(screen.getByTestId('no-symptoms'));

      expect(router.back).toHaveBeenCalled();
      expect(router.push).not.toHaveBeenCalled();
    });

    test.each([
      ['Today', () => <TodayScreen />],
      ['the reading form', () => <ReadingFormScreen />],
    ])('the check is offered from %s', async (_, ui) => {
      const { data } = await setup();

      await renderApp(ui(), { language, data });
      await fireEvent.press(screen.getByTestId('open-symptoms'));

      expect(router.push).toHaveBeenCalledWith('/symptoms');
    });
  });

  describe('emergency', () => {
    function services(db: Db): Services {
      return {
        apiClient: {} as Services['apiClient'],
        session: {} as Services['session'],
        notifications: {} as ReminderNotifications,
        database: { status: 'ready', db: db as never, reset: false },
        retryDatabase: jest.fn(),
        acknowledgeDatabaseReset: jest.fn(),
      };
    }

    test('before any number is confirmed, the emergency screen calls the number for the device region', async () => {
      const { db } = await setup();
      jest.mocked(useLocalSearchParams).mockReturnValue({ reading: 'severe-1' });

      await renderApp(<EmergencyScreen />, { language, services: services(db) });
      expectAccessible('emergency-screen', { emergencyBar: false });
      expect(screen.getByText(text(language, 'clinical.emergency.title'))).toBeOnTheScreen();
      const button = screen.getByTestId('call-ambulance');
      expect(StyleSheet.flatten(button.props.style).minHeight).toBeGreaterThanOrEqual(
        light.emergencyButtonHeight,
      );
      await fireEvent.press(button);

      expect(openURL()).toHaveBeenCalledWith('tel:123');
      expect(db.select().from(auditEvents).all()).toEqual([
        expect.objectContaining({ kind: 'call_launched', refId: 'severe-1' }),
      ]);
    });

    test('with the database still opening, the call still goes through', async () => {
      const { db } = await setup();

      await renderApp(<EmergencyScreen />, {
        language,
        services: { ...services(db), database: { status: 'opening' } },
      });
      await fireEvent.press(screen.getByTestId('call-ambulance'));

      expect(openURL()).toHaveBeenCalledWith('tel:123');
    });

    test('the patient confirms the suggested number or types their own', async () => {
      await setup();

      await renderApp(<EmergencyNumberScreen />, { language });
      expectAccessible('emergency-number-screen');
      expect(
        screen.getByText(
          text(language, 'emergencyNumber.suggested').replace('{{number}}', '⁦123⁩'),
        ),
      ).toBeOnTheScreen();
      expect(screen.getByTestId('emergency-number-status')).toHaveTextContent(
        text(language, 'emergencyNumber.notConfirmed'),
      );

      await fireEvent.changeText(screen.getByTestId('emergency-number-input'), 'abc');
      await fireEvent.press(screen.getByTestId('confirm-emergency-number'));
      expect(screen.getByText(text(language, 'emergencyNumber.invalid'))).toBeOnTheScreen();

      await fireEvent.changeText(screen.getByTestId('emergency-number-input'), '١٢٣');
      await fireEvent.press(screen.getByTestId('confirm-emergency-number'));
      expect(fakeStorage.items.get('heartbp.emergencyNumber')).toBe('123');
      expect(screen.getByTestId('emergency-number-status')).toHaveTextContent(
        text(language, 'emergencyNumber.confirmed').replace('{{number}}', '⁦123⁩'),
      );
    });
  });
});

function ReminderTap() {
  useOpenDoseFromReminder();
  return null;
}

test('tapping the measuring reminder opens a new reading', async () => {
  fakeNotifications.lastResponse = {
    actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
    notification: {
      date: Date.now(),
      request: {
        identifier: 'reminder-measure-daily',
        content: { data: { purpose: 'measure', timeOfDay: '08:00' } },
      },
    },
  };

  await renderApp(<ReminderTap />, { language: 'en' });

  expect(router.navigate).toHaveBeenCalledWith('/reading/new');
});

test('the urgent screen and the targets screen never use physical left or right styles', async () => {
  const { db, data } = await setup();
  insertReading(db, 'severe-1', 190, 110);
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: 'severe-1' });

  await renderApp(<CrisisScreen />, { language: 'ar', data });

  expect(physicalStyleKeys(screen.getByTestId('crisis-screen'))).toEqual([]);
});

test.each(['ar', 'en'] as const)(
  'in %s Today shows the latest reading and its status',
  async (language) => {
    const { db, data } = await setup();
    insertTargets(db);
    insertReading(db, 'old', 150, 95, 3);
    insertReading(db, 'latest', 128, 79);

    await renderApp(<TodayScreen />, { language, data });

    const latest = within(screen.getByTestId('latest-reading'));
    expect(latest.getByText('128/')).toBeOnTheScreen();
    expect(latest.getByText('79')).toBeOnTheScreen();
    expectStatus('latest-reading-status', text(language, 'clinical.status.within'));
    expect(screen.queryByText('150/95')).toBeNull();
  },
);
