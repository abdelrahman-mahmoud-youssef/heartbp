import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { router } from 'expo-router';
import {
  act,
  renderHook,
  renderRouter,
  screen,
  screen as routerScreen,
} from 'expo-router/testing-library';
import { useState, type ReactNode } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import * as mainLayout from '@/app/(main)/_layout';
import type { Db } from '@/core/db/db';
import { DeviceProvider, ServicesProvider, type Services } from '@/core/providers';
import { ThemeProvider } from '@/core/theme/theme-provider';
import { ReminderNotifications } from '@/features/medications/data/reminder-notifications';

import { createMigratedDb } from '../../test/create-test-db';
import { fakeStorage } from '../../test/fakes/kv-store';
import { OnboardingProvider, useOnboardingControl } from './onboarding';

jest.mock('drizzle-orm/expo-sqlite/migrator', () => ({
  ...jest.requireActual('drizzle-orm/expo-sqlite/migrator'),
  useMigrations: jest.fn(),
}));
jest.mock('expo-sqlite', () => ({
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));
jest.mock('expo-network', () => ({
  addNetworkStateListener: () => ({ remove: () => undefined }),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const reminderText = () => ({
  title: 'Medication reminder',
  body: 'It is time for your medication.',
  measureTitle: 'HeartBP reminder',
  measureBody: "Open the app for today's check.",
  channelName: 'channel',
  channelDescription: 'description',
});

beforeEach(() => fakeStorage.reset());

test('completing onboarding is kept on the device, and a reset clears it', async () => {
  const { result } = await renderHook(() => useOnboardingControl());
  expect(result.current.done).toBe(false);

  await act(async () => result.current.complete());
  expect(result.current.done).toBe(true);
  expect(fakeStorage.items.get('heartbp.onboardingDone')).toBe('1');

  await act(async () => result.current.reset());
  expect(result.current.done).toBe(false);
  expect(fakeStorage.items.has('heartbp.onboardingDone')).toBe(false);
});

async function renderMain(initialDone: boolean, initialUrl?: string) {
  jest.mocked(useMigrations).mockReturnValue({ success: true, error: undefined });
  const db: Db = await createMigratedDb();
  const services: Services = {
    apiClient: {} as Services['apiClient'],
    session: { request: jest.fn() } as unknown as Services['session'],
    notifications: new ReminderNotifications(reminderText),
    database: { status: 'ready', db: db as never, reset: false },
    retryDatabase: jest.fn(),
    acknowledgeDatabaseReset: jest.fn(),
  };
  const control = { finish: () => undefined as void };
  function Providers({ children }: { children: ReactNode }) {
    const [done, setDone] = useState(initialDone);
    control.finish = () => setDone(true);
    return (
      <SafeAreaProvider initialMetrics={metrics}>
        <ServicesProvider value={services}>
          <DeviceProvider
            value={{
              linked: true,
              resetDevice: jest.fn(),
              joinAccount: jest.fn(),
              startAccount: jest.fn(),
            }}
          >
            <OnboardingProvider value={{ done, complete: jest.fn(), reset: jest.fn() }}>
              <ThemeProvider language="ar">{children}</ThemeProvider>
            </OnboardingProvider>
          </DeviceProvider>
        </ServicesProvider>
      </SafeAreaProvider>
    );
  }
  await renderRouter(
    {
      '(main)/_layout': mainLayout,
      '(main)/about': () => <Text>about route</Text>,
      '(main)/onboarding': () => <Text>onboarding route</Text>,
      '(main)/(tabs)/index': () => <Text>today route</Text>,
      '(main)/reading/new': () => <Text>new reading route</Text>,
    },
    { wrapper: Providers, initialUrl },
  );
  return control;
}

test('a first start shows onboarding, not the first route by file name, and then the tabs', async () => {
  const control = await renderMain(false);
  expect(screen.getByText('onboarding route')).toBeOnTheScreen();
  expect(screen.queryByText('today route')).toBeNull();
  expect(screen.queryByText('about route')).toBeNull();

  await act(async () => control.finish());

  expect(screen.getByText('today route')).toBeOnTheScreen();
  expect(screen.queryByText('onboarding route')).toBeNull();
});

test('a start after onboarding opens Home', async () => {
  await renderMain(true);
  expect(screen.getByText('today route')).toBeOnTheScreen();
  expect(routerScreen).toHavePathname('/');
});

test('a link straight to a page keeps Home under it, so back returns there', async () => {
  await renderMain(true, '/reading/new');
  expect(screen.getByText('new reading route')).toBeOnTheScreen();

  await act(async () => router.back());

  expect(screen.getByText('today route')).toBeOnTheScreen();
});
