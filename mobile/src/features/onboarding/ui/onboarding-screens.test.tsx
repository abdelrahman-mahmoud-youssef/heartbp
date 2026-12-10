import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { createDataServices } from '@/core/data-services';
import type { Db } from '@/core/db/db';
import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';
import { OnboardingProvider } from '@/core/onboarding';
import { SetupPrompts } from '@/features/emergency/ui/setup-prompts';
import { ReminderNotifications } from '@/features/medications/data/reminder-notifications';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakeNotifications } from '../../../../test/fakes/expo-notifications';
import { fakeStorage } from '../../../../test/fakes/kv-store';
import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
import { OnboardingScreen } from './onboarding-screen';

jest.mock('expo-sqlite', () => ({
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));
const mockFocusEffects: (() => void)[] = [];
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  useFocusEffect: (effect: () => void) => mockFocusEffects.push(effect),
  Link: jest.requireActual('react-native').Text,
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

beforeEach(() => {
  jest.clearAllMocks();
  fakeStorage.reset();
  fakeNotifications.reset();
});

afterEach(() => jest.restoreAllMocks());

describe.each(['ar', 'en'] as const)('in %s', (language) => {
  async function renderOnboarding() {
    const { data } = await setup();
    const complete = jest.fn();
    await renderApp(
      <OnboardingProvider value={{ done: false, complete, reset: jest.fn() }}>
        <OnboardingScreen />
      </OnboardingProvider>,
      { language, data },
    );
    return { complete };
  }

  test('each step can be passed, the emergency button is on every one, and the last finishes', async () => {
    const { complete } = await renderOnboarding();

    expectAccessible('onboarding-welcome');
    await fireEvent.press(screen.getByTestId('onboarding-start'));
    expectAccessible('emergency-number-screen');
    await fireEvent.press(screen.getByTestId('onboarding-continue'));
    expectAccessible('emergency-contacts-screen');
    await fireEvent.press(screen.getByTestId('onboarding-continue'));
    expectAccessible('reminders-screen');
    expect(complete).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: text(language, 'reminders.notNow') }));

    expect(complete).toHaveBeenCalledTimes(1);
    expect(router.back).not.toHaveBeenCalled();
  });

  test('the whole setup can be skipped from the first screen', async () => {
    const { complete } = await renderOnboarding();

    await fireEvent.press(screen.getByTestId('onboarding-skip'));

    expect(complete).toHaveBeenCalledTimes(1);
  });

  test('the number step confirms the number before moving on', async () => {
    await renderOnboarding();
    await fireEvent.press(screen.getByTestId('onboarding-start'));

    await fireEvent.press(screen.getByTestId('confirm-emergency-number'));

    expect(fakeStorage.items.get('heartbp.emergencyNumber')).toBe('123');
    expect(screen.getByTestId('onboarding-continue')).toBeOnTheScreen();
  });

  describe('the setup prompts on Today', () => {
    test('a skipped setup leaves links to finish it, and nothing asks for a permission', async () => {
      const { data } = await setup();

      await renderApp(<SetupPrompts />, { language, data });
      await fireEvent.press(screen.getByTestId('setup-number'));
      await fireEvent.press(screen.getByTestId('setup-contacts'));

      expect(jest.mocked(router.push).mock.calls).toEqual([
        ['/emergency-number'],
        ['/emergency-contacts'],
      ]);
      expect(fakeNotifications.calls.scheduled).toEqual([]);
    });

    test('a number confirmed on its own screen clears its prompt on return to Today', async () => {
      const { data } = await setup();

      await renderApp(<SetupPrompts />, { language, data });
      expect(screen.getByTestId('setup-number')).toBeOnTheScreen();
      fakeStorage.items.set('heartbp.emergencyNumber', '123');
      await act(async () => mockFocusEffects.at(-1)?.());

      expect(screen.queryByTestId('setup-number')).toBeNull();
      expect(screen.getByTestId('setup-contacts')).toBeOnTheScreen();
    });

    test('a confirmed number and a contact leave nothing to finish', async () => {
      const { data } = await setup();
      fakeStorage.items.set('heartbp.emergencyNumber', '123');
      data.contacts.add({ name: 'Sara', phoneE164: '+12025550123' });

      await renderApp(<SetupPrompts />, { language, data });

      expect(screen.queryByTestId('setup-prompts')).toBeNull();
    });
  });
});
