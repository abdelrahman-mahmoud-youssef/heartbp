import { act, fireEvent, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Platform, StyleSheet } from 'react-native';

import { createDataServices, type DataServices } from '@/core/data-services';
import type { Db } from '@/core/db/db';
import { syncOutbox } from '@/core/db/sync-tables';
import ar from '@/core/i18n/ar.json';
import { formatTime } from '@/core/i18n/format';
import i18n from '@/core/i18n/i18n';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';
import { light } from '@/core/theme/tokens';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakePicker } from '../../../../test/fakes/datetimepicker';
import { fakeNotifications } from '../../../../test/fakes/expo-notifications';
import { physicalStyleKeys } from '../../../../test/layout';
import { renderApp } from '../../../../test/render-app';
import { ReminderNotifications } from '../data/reminder-notifications';
import { doseEvents, medications, medicationSchedules } from '../data/tables';
import { localDateOf, toInstant } from '../domain/local-time';
import { validateMedication } from '../domain/medication-input';
import { EVERY_DAY } from '../domain/weekdays';
import { HistoryScreen } from './history-screen';
import { MedicationFormScreen } from './medication-form-screen';
import { MedicationsScreen } from './medications-screen';
import { RemindersScreen } from './reminders-screen';
import { TodayScreen } from './today-screen';
import { useOpenDoseFromReminder } from './use-open-dose-from-reminder';

// useLiveQuery subscribes to table changes; the jest-expo stub returns no subscription to remove.
jest.mock('expo-sqlite', () => ({
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), navigate: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
}));

const offlineSession = {
  request: async () => {
    throw new Error('not used');
  },
};

const reminderText = () => ({
  title: 'title',
  body: 'body',
  channelName: 'channel',
  channelDescription: 'description',
  measureTitle: 'measure title',
  measureBody: 'measure body',
});

async function setup() {
  const db: Db = await createMigratedDb();
  const data = createDataServices(db, offlineSession, new ReminderNotifications(reminderText));
  jest.spyOn(data.syncEngine, 'kick').mockImplementation(() => undefined);
  return { db, data };
}

function addMedication(data: DataServices, doseText = '  ½ قرص بعد الأكل') {
  const result = validateMedication({
    name: 'Amlodipine',
    doseText,
    instructions: '',
    times: ['23:59'],
    weekdays: EVERY_DAY,
    startDate: '2026-01-01',
    endDate: null,
  });
  if (!result.ok) throw new Error('invalid');
  return data.medications.create(result.value);
}

function text(language: Language, key: string): string {
  const file: unknown = language === 'ar' ? ar : en;
  return key.split('.').reduce<any>((node, part) => node[part], file);
}

function expectAccessible(testID: string) {
  expect(physicalStyleKeys(screen.getByTestId(testID))).toEqual([]);
  for (const button of screen.queryAllByRole('button')) {
    expect(StyleSheet.flatten(button.props.style).minHeight).toBeGreaterThanOrEqual(
      light.touchTarget,
    );
  }
}

afterEach(() => jest.restoreAllMocks());

beforeEach(() => {
  jest.clearAllMocks();
  fakeNotifications.reset();
  jest.mocked(useLocalSearchParams).mockReturnValue({});
});

function ReminderTap() {
  useOpenDoseFromReminder();
  return null;
}

test('tapping a repeating reminder opens Today at that day’s dose', async () => {
  const fired = new Date(2026, 10, 27, 8, 0).getTime();
  fakeNotifications.lastResponse = {
    actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
    notification: {
      date: fired,
      request: {
        identifier: 'reminder-s1-daily',
        content: { data: { medicationId: 'med-1', timeOfDay: '08:00', scheduledLocal: null } },
      },
    },
  };

  await renderApp(<ReminderTap />, { language: 'en' });

  expect(router.navigate).toHaveBeenCalledWith({
    pathname: '/',
    params: { slot: 'med-1|2026-11-27T08:00' },
  });
});

describe.each(['ar', 'en'] as const)('in %s', (language) => {
  test('Today lists the day’s doses with the dose text exactly as entered', async () => {
    const { data } = await setup();
    addMedication(data);
    await data.scheduler.sync();
    data.syncEngine.refreshCounts();

    await renderApp(<TodayScreen />, { language, data });

    expect(await screen.findByText('Amlodipine')).toBeOnTheScreen();
    expect(screen.getByText('  ½ قرص بعد الأكل')).toBeOnTheScreen();
    expect(screen.getByText(text(language, 'today.status.pending'))).toBeOnTheScreen();
    expect(screen.getByText(i18n.t('sync.pending', { count: 2 }))).toBeOnTheScreen();
    expectAccessible('today-screen');
  });

  test('marking a dose taken records it and starts a sync', async () => {
    const { db, data } = await setup();
    addMedication(data);
    await data.scheduler.sync();
    const dose = db
      .select()
      .from(doseEvents)
      .all()
      .find((d) => d.scheduledLocal.endsWith('T23:59'))!;
    expect(dose.scheduledLocal.startsWith(localDateOf(new Date()))).toBe(true);

    await renderApp(<TodayScreen />, { language, data });
    await fireEvent.press(await screen.findByTestId(`take-${dose.id}`));

    expect(
      db
        .select()
        .from(doseEvents)
        .all()
        .find((d) => d.id === dose.id)?.status,
    ).toBe('taken');
    expect(db.select().from(syncOutbox).all().at(-1)).toMatchObject({ entityId: dose.id });
    expect(data.syncEngine.kick).toHaveBeenCalled();
  });

  test('a reminder opens Today at its dose', async () => {
    const { db, data } = await setup();
    addMedication(data);
    await data.scheduler.sync();
    const dose = db
      .select()
      .from(doseEvents)
      .all()
      .find((d) => d.scheduledLocal.endsWith('T23:59'))!;
    jest.mocked(useLocalSearchParams).mockReturnValue({
      slot: `${dose.medicationId}|${dose.scheduledLocal}`,
    });

    await renderApp(<TodayScreen />, { language, data });

    expect(await screen.findByText(text(language, 'today.fromReminder'))).toBeOnTheScreen();
  });

  test('Today without doses says so and offers to add a medication', async () => {
    const { data } = await setup();
    fakeNotifications.permission = 'denied';

    await renderApp(<TodayScreen />, { language, data });

    expect(await screen.findByText(text(language, 'today.empty'))).toBeOnTheScreen();
    expect(await screen.findByTestId('reminders-off-notice')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: text(language, 'medications.add') }));
    expect(router.push).toHaveBeenCalledWith('/medication/new');
    expectAccessible('today-screen');
  });

  test('the late-reminder notice shows when exact alarms are not allowed, and can be hidden', async () => {
    const { data } = await setup();
    fakeNotifications.exactAlarm = false;
    jest.spyOn(data.notifications, 'exactAlarmGranted').mockResolvedValue(false);

    await renderApp(<MedicationsScreen />, { language, data });

    expect(await screen.findByTestId('reminders-late-notice')).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: text(language, 'reminders.hideNotice') }),
    );
    expect(screen.queryByTestId('reminders-late-notice')).toBeNull();
  });

  test('Medications lists each medication and opens it for editing', async () => {
    const { data } = await setup();
    const id = addMedication(data);

    await renderApp(<MedicationsScreen />, { language, data });
    const row = await screen.findByRole('button', {
      name: text(language, 'medications.edit').replace('{{name}}', 'Amlodipine'),
    });
    await fireEvent.press(row);

    expect(router.push).toHaveBeenCalledWith({ pathname: '/medication/[id]', params: { id } });
    expectAccessible('medications-screen');
  });

  test('the form explains each problem and saves nothing until it is fixed', async () => {
    const { db, data } = await setup();

    await renderApp(<MedicationFormScreen />, { language, data });
    await fireEvent.press(screen.getByTestId('save-medication'));

    expect(screen.getAllByText(text(language, 'form.errors.required'))).toHaveLength(2);
    expect(db.select().from(medications).all()).toEqual([]);
    expectAccessible('medication-form-screen');
  });

  test('a time chosen in the native picker is shown in 12-hour time and saved', async () => {
    const { db, data } = await setup();

    await renderApp(<MedicationFormScreen />, { language, data });
    await fireEvent.press(screen.getByTestId('time-0'));
    await fireEvent(
      screen.getByTestId('time-0-picker'),
      'change',
      { type: 'set' },
      new Date(2000, 0, 1, 21, 15),
    );

    expect(screen.getByText(formatTime('21:15', language))).toBeOnTheScreen();
    expect(formatTime('21:15', language)).toMatch(language === 'ar' ? /^9:15 م$/ : /^9:15 PM$/);
    await fireEvent.changeText(screen.getByLabelText(text(language, 'form.name')), 'Bisoprolol');
    await fireEvent.changeText(screen.getByLabelText(text(language, 'form.doseText')), '5 mg');
    await fireEvent.press(screen.getByTestId('save-medication'));

    expect(
      db
        .select()
        .from(medicationSchedules)
        .all()
        .map((s) => s.timeOfDay),
    ).toEqual(['21:15']);
  });

  test('on Android the picker is the system dialog, and cancelling changes nothing', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const { data } = await setup();

    await renderApp(<MedicationFormScreen />, { language, data });
    await fireEvent.press(screen.getByTestId('time-0'));
    const dialog = fakePicker.opened.at(-1)!;
    expect(dialog).toMatchObject({ mode: 'time', is24Hour: false });

    await act(async () => dialog.onChange({ type: 'dismissed' }));
    expect(screen.getByText(formatTime('08:00', language))).toBeOnTheScreen();
    await act(async () => dialog.onChange({ type: 'set' }, new Date(2000, 0, 1, 7, 45)));
    expect(screen.getByText(formatTime('07:45', language))).toBeOnTheScreen();
  });

  test('saving a new medication stores it, queues it and asks about reminders first', async () => {
    const { db, data } = await setup();
    fakeNotifications.permission = 'undetermined';

    await renderApp(<MedicationFormScreen />, { language, data });
    await screen.findByTestId('medication-form-screen');
    await fireEvent.changeText(screen.getByLabelText(text(language, 'form.name')), 'Bisoprolol');
    await fireEvent.changeText(screen.getByLabelText(text(language, 'form.doseText')), '½ tablet');
    await fireEvent.press(screen.getByTestId('save-medication'));

    expect(db.select().from(medications).all()).toEqual([
      expect.objectContaining({ name: 'Bisoprolol', doseText: '½ tablet', version: 0 }),
    ]);
    expect(
      db
        .select()
        .from(syncOutbox)
        .all()
        .map((e) => e.entity),
    ).toEqual(['medication', 'medication_schedule']);
    expect(router.replace).toHaveBeenCalledWith('/reminders');
  });

  test('History shows past doses with their status', async () => {
    const { db, data } = await setup();
    const id = addMedication(data, '5 mg');
    const yesterday = new Date(Date.now() - 24 * 60 * 60_000);
    const local = `${localDateOf(yesterday)}T09:00`;
    db.insert(doseEvents)
      .values({
        id: 'past',
        medicationId: id,
        scheduleId: 'schedule',
        scheduledLocal: local,
        scheduledAt: toInstant(local),
        status: 'skipped',
        createdAt: yesterday,
        updatedAt: yesterday,
      })
      .run();

    await renderApp(<HistoryScreen />, { language, data });

    expect(await screen.findByText(text(language, 'today.status.skipped'))).toBeOnTheScreen();
    expect(screen.getByText('5 mg')).toBeOnTheScreen();
    expectAccessible('history-screen');
  });

  test('the reminders explanation asks for permission only when the patient chooses to', async () => {
    const { data } = await setup();
    fakeNotifications.permission = 'undetermined';

    await renderApp(<RemindersScreen />, { language, data });
    expect(fakeNotifications.permission).toBe('undetermined');
    await fireEvent.press(screen.getByTestId('allow-reminders'));

    expect(fakeNotifications.permission).toBe('granted');
    expect(router.back).toHaveBeenCalled();
    expectAccessible('reminders-screen');
  });
});

test.each([
  [
    'an iOS fire date in seconds',
    new Date(2026, 10, 27, 8, 0).getTime() / 1000,
    'med-1|2026-11-27T08:00',
  ],
  [
    'a tap after midnight for a late-night dose',
    new Date(2026, 10, 28, 0, 10).getTime(),
    'med-1|2026-11-27T23:30',
  ],
])('tapping a reminder with %s opens the right dose', async (_, date, slot) => {
  fakeNotifications.lastResponse = {
    actionIdentifier: 'expo.modules.notifications.actions.DEFAULT',
    notification: {
      date,
      request: {
        identifier: `reminder-${slot}`,
        content: { data: { medicationId: 'med-1', timeOfDay: slot.slice(-5) } },
      },
    },
  };

  await renderApp(<ReminderTap />, { language: 'en' });

  expect(router.navigate).toHaveBeenCalledWith({ pathname: '/', params: { slot } });
});

test('a reminder tapped the next day still shows its dose on Today', async () => {
  const { db, data } = await setup();
  const id = addMedication(data, '5 mg');
  const yesterday = localDateOf(new Date(Date.now() - 24 * 60 * 60_000));
  const local = `${yesterday}T23:30`;
  db.insert(doseEvents)
    .values({
      id: 'late-dose',
      medicationId: id,
      scheduleId: 'schedule',
      scheduledLocal: local,
      scheduledAt: toInstant(local),
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .run();
  jest.mocked(useLocalSearchParams).mockReturnValue({ slot: `${id}|${local}` });

  await renderApp(<TodayScreen />, { language: 'en', data });

  expect(await screen.findByTestId('dose-late-dose')).toBeOnTheScreen();
  expect(screen.getByText(text('en', 'today.fromReminder'))).toBeOnTheScreen();
});

test('with reminders off and too many reminders, both notices show', async () => {
  const { data } = await setup();
  fakeNotifications.permission = 'denied';
  jest.spyOn(data.scheduler, 'getLimit').mockReturnValue({ needed: 70, limit: 60 });

  await renderApp(<TodayScreen />, { language: 'en', data });

  expect(await screen.findByTestId('reminders-off-notice')).toBeOnTheScreen();
  expect(screen.getByTestId('reminders-over-limit-notice')).toBeOnTheScreen();
});
