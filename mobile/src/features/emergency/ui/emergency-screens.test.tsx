import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';

import { auditEvents } from '@/core/audit/audit-events';
import { createDataServices } from '@/core/data-services';
import type { Db } from '@/core/db/db';
import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';
import { ServicesProvider, type Services } from '@/core/providers';
import { ReminderNotifications } from '@/features/medications/data/reminder-notifications';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakeContacts } from '../../../../test/fakes/expo-contacts';
import { fakeLocation } from '../../../../test/fakes/expo-location';
import { fakeSms } from '../../../../test/fakes/expo-sms';
import { fakeStorage } from '../../../../test/fakes/kv-store';
import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
import { emergencyLocationTimeoutMs, maxEmergencyContacts } from '../domain/emergency-config';
import { EmergencyContactsScreen } from './emergency-contacts-screen';
import { EmergencyScreen } from './emergency-screen';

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

function services(db: Db | null): Services {
  return {
    apiClient: {} as Services['apiClient'],
    session: {} as Services['session'],
    notifications: {} as ReminderNotifications,
    database:
      db == null ? { status: 'opening' } : { status: 'ready', db: db as never, reset: false },
    retryDatabase: jest.fn(),
    acknowledgeDatabaseReset: jest.fn(),
  };
}

function text(language: Language, key: string): string {
  const file: unknown = language === 'ar' ? ar : en;
  return key.split('.').reduce<any>((node, part) => node[part], file);
}

const cairo = { coords: { latitude: 30.044419, longitude: 31.235711 }, timestamp: Date.now() };

async function settle() {
  await act(async () => undefined);
}

beforeEach(() => {
  jest.clearAllMocks();
  fakeStorage.reset();
  fakeLocation.reset();
  fakeSms.reset();
  fakeContacts.reset();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe.each(['ar', 'en'] as const)('in %s', (language) => {
  describe('the emergency screen', () => {
    test('messages every contact with a map link, and records a confirmed send', async () => {
      const { db, data } = await setup();
      data.contacts.add({ name: 'أحمد', phoneE164: '+201001234567' });
      data.contacts.add({ name: 'Sara', phoneE164: '+12025550123' });
      fakeLocation.permission = { granted: true, status: 'granted', canAskAgain: true };
      fakeLocation.current = Promise.resolve(cairo);

      await renderApp(<EmergencyScreen />, { language, services: services(db) });
      await settle();
      expectAccessible('emergency-screen', { emergencyBar: false });
      expect(
        within(screen.getByTestId('close-page')).getByText(text(language, 'common.close')),
      ).toBeOnTheScreen();
      expect(screen.getByTestId('location-status')).toHaveTextContent(
        text(language, 'clinical.emergency.locationFresh'),
      );
      await fireEvent.press(screen.getByTestId('alert-contacts'));
      await settle();

      expect(fakeSms.sent).toEqual([
        {
          addresses: ['+201001234567', '+12025550123'],
          message: [
            text(language, 'clinical.emergency.smsHelp'),
            text(language, 'clinical.emergency.smsLocation').replace(
              '{{link}}',
              'https://maps.google.com/?q=30.04442,31.23571',
            ),
          ].join('\n\n'),
        },
      ]);
      expect(db.select().from(auditEvents).all()).toEqual([
        expect.objectContaining({ kind: 'contact_notified', refId: null }),
      ]);
      expect(fakeLocation.requests).toBe(0);
    });

    test('the call stays first, and the nearest hospitals open from below it', async () => {
      const { db } = await setup();

      await renderApp(<EmergencyScreen />, { language, services: services(db) });
      await settle();

      const ids = screen
        .getAllByRole('button')
        .map((b) => b.props.testID)
        .filter((id) => id != null);
      expect(ids.indexOf('call-ambulance')).toBe(0);
      expect(ids.indexOf('open-hospitals')).toBeGreaterThan(ids.indexOf('call-ambulance'));
      await fireEvent.press(screen.getByText(text(language, 'hospitals.open')));
      expect(router.push).toHaveBeenCalledWith('/nearest-hospitals');
    });

    test('an unconfirmed send is not recorded as a notified contact', async () => {
      const { db, data } = await setup();
      data.contacts.add({ name: 'Sara', phoneE164: '+12025550123' });
      fakeSms.result = 'unknown';

      await renderApp(<EmergencyScreen />, { language, services: services(db) });
      await fireEvent.press(screen.getByTestId('alert-contacts'));
      await settle();

      expect(fakeSms.sent).toHaveLength(1);
      expect(db.select().from(auditEvents).all()).toEqual([]);
    });

    test('without location permission it never asks, and the message goes without a location', async () => {
      const { db } = await setup();

      await renderApp(<EmergencyScreen />, { language, services: services(db) });
      await settle();
      expect(screen.getByTestId('location-status')).toHaveTextContent(
        text(language, 'clinical.emergency.locationOff'),
      );
      expect(screen.getByText(text(language, 'clinical.emergency.noContacts'))).toBeOnTheScreen();
      await fireEvent.press(screen.getByTestId('alert-contacts'));
      await settle();

      expect(fakeLocation.requests).toBe(0);
      expect(fakeSms.sent).toEqual([
        { addresses: [], message: text(language, 'clinical.emergency.smsHelp') },
      ]);
    });

    test('with no fresh fix in time, the last known position is used with its time', async () => {
      jest.useFakeTimers({ now: new Date(2026, 10, 29, 9, 0) });
      const { db } = await setup();
      fakeLocation.permission = { granted: true, status: 'granted', canAskAgain: true };
      fakeLocation.lastKnown = { ...cairo, timestamp: new Date(2026, 10, 29, 8, 40).getTime() };

      await renderApp(<EmergencyScreen />, { language, services: services(db) });
      await settle();
      expect(screen.getByTestId('location-status')).toHaveTextContent(
        text(language, 'clinical.emergency.locating'),
      );
      await act(async () => {
        jest.advanceTimersByTime(emergencyLocationTimeoutMs);
      });

      expect(screen.getByTestId('location-status')).toHaveTextContent(/8:40/);
      await fireEvent.press(screen.getByTestId('alert-contacts'));
      await settle();
      expect(fakeSms.sent[0].message).toContain('https://maps.google.com/?q=30.04442,31.23571');
      expect(fakeSms.sent[0].message).toContain('8:40');
    });

    test('with the database still opening, the message still opens, with no recipients', async () => {
      await renderApp(<EmergencyScreen />, { language, services: services(null) });
      await fireEvent.press(screen.getByTestId('alert-contacts'));
      await settle();

      expect(fakeSms.sent).toEqual([expect.objectContaining({ addresses: [] })]);
    });

    test('once the database opens, the note about having no contacts goes away', async () => {
      const { db, data } = await setup();
      data.contacts.add({ name: 'Sara', phoneE164: '+12025550123' });
      const noContacts = text(language, 'clinical.emergency.noContacts');
      let openDatabase = () => undefined as void;
      function Opening() {
        const [ready, setReady] = useState(false);
        openDatabase = () => setReady(true);
        return (
          <ServicesProvider value={services(ready ? db : null)}>
            <EmergencyScreen />
          </ServicesProvider>
        );
      }

      await renderApp(<Opening />, { language });
      expect(screen.getByText(noContacts)).toBeOnTheScreen();
      await act(async () => openDatabase());

      expect(screen.queryByText(noContacts)).toBeNull();
    });

    test('a phone that cannot send texts says so and points to the call', async () => {
      const { db } = await setup();
      fakeSms.available = false;

      await renderApp(<EmergencyScreen />, { language, services: services(db) });
      await fireEvent.press(screen.getByTestId('alert-contacts'));
      await settle();

      expect(
        screen.getByText(text(language, 'clinical.emergency.smsUnavailable')),
      ).toBeOnTheScreen();
      expect(screen.getByTestId('call-ambulance')).toBeOnTheScreen();
    });
  });

  describe('the contacts screen', () => {
    test('a typed local number is saved in international form', async () => {
      const { data } = await setup();

      await renderApp(<EmergencyContactsScreen />, { language, data });
      await settle();
      expectAccessible('emergency-contacts-screen');
      await fireEvent.changeText(screen.getByTestId('contact-name'), 'أحمد');
      await fireEvent.changeText(screen.getByTestId('contact-phone'), '٠١٠٠١٢٣٤٥٦٧');
      await fireEvent.press(screen.getByTestId('add-contact'));

      expect(data.contacts.listQuery().all()).toEqual([
        expect.objectContaining({ name: 'أحمد', phoneE164: '+201001234567' }),
      ]);
    });

    test('a wrong number or a missing name is explained, and nothing is saved', async () => {
      const { data } = await setup();

      await renderApp(<EmergencyContactsScreen />, { language, data });
      await fireEvent.changeText(screen.getByTestId('contact-phone'), '123');
      await fireEvent.press(screen.getByTestId('add-contact'));

      expect(screen.getByText(text(language, 'emergencyContacts.nameRequired'))).toBeOnTheScreen();
      expect(screen.getByText(text(language, 'emergencyContacts.phoneInvalid'))).toBeOnTheScreen();
      expect(data.contacts.listQuery().all()).toEqual([]);
    });

    test('a contact picked from the address book fills the form', async () => {
      const { data } = await setup();
      fakeContacts.picked = { name: 'Sara Ali', phones: ['+1 202 555 0123'] };

      await renderApp(<EmergencyContactsScreen />, { language, data });
      await fireEvent.press(screen.getByTestId('choose-contact'));
      await settle();
      await fireEvent.press(screen.getByTestId('add-contact'));

      expect(data.contacts.listQuery().all()).toEqual([
        expect.objectContaining({ name: 'Sara Ali', phoneE164: '+12025550123' }),
      ]);
    });

    test('a refused address book leaves typing open', async () => {
      const { data } = await setup();
      fakeContacts.granted = false;

      await renderApp(<EmergencyContactsScreen />, { language, data });
      await fireEvent.press(screen.getByTestId('choose-contact'));
      await settle();

      expect(screen.getByText(text(language, 'emergencyContacts.chooseDenied'))).toBeOnTheScreen();
      expect(screen.getByTestId('contact-phone')).toBeOnTheScreen();
    });

    test('at the limit the form is replaced by a note', async () => {
      const { data } = await setup();
      const ids = Array.from({ length: maxEmergencyContacts }, (_, i) =>
        data.contacts.add({ name: `Contact ${i}`, phoneE164: `+20100123456${i}` }),
      );

      await renderApp(<EmergencyContactsScreen />, { language, data });
      expect(screen.getByText(text(language, 'emergencyContacts.full'))).toBeOnTheScreen();
      expect(screen.queryByTestId('add-contact')).toBeNull();
      await fireEvent.press(screen.getByTestId(`remove-${ids[0]}`));

      expect(data.contacts.listQuery().all()).toHaveLength(maxEmergencyContacts - 1);
    });

    test('location is asked for here, after the explanation, and only when the patient taps', async () => {
      const { data } = await setup();

      await renderApp(<EmergencyContactsScreen />, { language, data });
      await settle();
      expect(fakeLocation.requests).toBe(0);
      await fireEvent.press(screen.getByTestId('allow-location'));
      await settle();

      expect(fakeLocation.requests).toBe(1);
      expect(screen.getByTestId('location-on')).toBeOnTheScreen();
    });

    test('a blocked permission offers the phone settings', async () => {
      const { data } = await setup();
      fakeLocation.permission = { granted: false, status: 'denied', canAskAgain: false };
      const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);

      await renderApp(<EmergencyContactsScreen />, { language, data });
      await settle();
      await fireEvent.press(screen.getByTestId('open-settings'));

      expect(openSettings).toHaveBeenCalled();
      expect(screen.queryByTestId('allow-location')).toBeNull();
    });
  });

  test('the emergency button on any screen opens the emergency screen', async () => {
    const { data } = await setup();

    await renderApp(<EmergencyContactsScreen />, { language, data });
    await fireEvent.press(screen.getByTestId('emergency-bar'));

    expect(router.push).toHaveBeenCalledWith('/emergency');
  });
});
