import { fireEvent, screen } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';

import { createDataServices, type DataServices } from '@/core/data-services';
import type { Db } from '@/core/db/db';
import { syncOutbox } from '@/core/db/sync-tables';
import ar from '@/core/i18n/ar.json';
import i18n from '@/core/i18n/i18n';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';
import { light } from '@/core/theme/tokens';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakeNotifications } from '../../../../test/fakes/expo-notifications';
import { physicalStyleKeys } from '../../../../test/layout';
import { renderApp } from '../../../../test/render-app';
import { ReminderNotifications } from '../data/reminder-notifications';
import { doseEvents, medications } from '../data/tables';
import { localDateOf, toInstant } from '../domain/local-time';
import { validateMedication } from '../domain/medication-input';
import { EVERY_DAY } from '../domain/weekdays';
import { HistoryScreen } from './history-screen';
import { MedicationFormScreen } from './medication-form-screen';
import { MedicationsScreen } from './medications-screen';
import { RemindersScreen } from './reminders-screen';
import { TodayScreen } from './today-screen';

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

beforeEach(() => {
  jest.clearAllMocks();
  fakeNotifications.reset();
  jest.mocked(useLocalSearchParams).mockReturnValue({});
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
    jest.mocked(useLocalSearchParams).mockReturnValue({ dose: dose.id });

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
    await fireEvent.changeText(
      screen.getByLabelText(text(language, 'form.timeLabel').replace('{{number}}', '1')),
      '8',
    );
    await fireEvent.press(screen.getByTestId('save-medication'));
    expect(screen.getByText(text(language, 'form.errors.timeInvalid'))).toBeOnTheScreen();

    await fireEvent.changeText(
      screen.getByLabelText(text(language, 'form.timeLabel').replace('{{number}}', '1')),
      '٠٨:٣٠',
    );
    await fireEvent.press(screen.getByTestId('save-medication'));
    expect(screen.getAllByText(text(language, 'form.errors.required'))).toHaveLength(2);
    expect(db.select().from(medications).all()).toEqual([]);
    expectAccessible('medication-form-screen');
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
