import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { screen } from '@testing-library/react-native';
import { renderRouter, screen as routerScreen } from 'expo-router/testing-library';
import { Text } from 'react-native';

import HistoryRedirect from '@/app/(main)/history';
import SettingsRedirect from '@/app/(main)/settings';

import { destinations, isActive } from './destinations';

const appDirectory = join(__dirname, '..', '..', 'app');

const routeFile = (path: string) => {
  const name = path === '/' ? 'index' : path.slice(1);
  return [
    join(appDirectory, '(main)', '(tabs)', `${name}.tsx`),
    join(appDirectory, '(main)', `${name}.tsx`),
    join(appDirectory, `${name}.tsx`),
  ].some(existsSync);
};

const deepLinkTargets = [
  '/',
  '/readings',
  '/medications',
  '/assistant',
  '/more',
  '/history',
  '/settings',
  '/hospitals',
  '/nearest-hospitals',
  '/report',
  '/breathing',
  '/symptoms',
  '/emergency',
  '/reading/new',
  '/reading/urgent',
  '/medication/new',
  '/reminders',
  '/reminder-settings',
  '/emergency-contacts',
  '/emergency-number',
  '/link-device',
  '/join-account',
  '/devices',
  '/targets',
  '/about',
  '/privacy',
  '/connect',
];

test('there are five tabs, each with a route file', () => {
  expect(destinations.map((d) => d.key)).toEqual([
    'home',
    'readings',
    'medications',
    'assistant',
    'more',
  ]);
  for (const { href } of destinations) expect(routeFile(String(href))).toBe(true);
});

test.each(deepLinkTargets)('%s has a route', (path) => {
  expect(routeFile(path)).toBe(true);
});

test('every deep link target highlights at most one tab', () => {
  for (const path of deepLinkTargets) {
    const active = destinations.filter((d) => isActive(d.key, path));
    expect(active.length).toBeLessThanOrEqual(1);
  }
});

test.each([
  ['/', 'home'],
  ['/readings', 'readings'],
  ['/history', 'readings'],
  ['/report', 'readings'],
  ['/reading/new', 'readings'],
  ['/medications', 'medications'],
  ['/medication/new', 'medications'],
  ['/assistant', 'assistant'],
  ['/more', 'more'],
  ['/settings', 'more'],
  ['/reminders', 'more'],
  ['/hospitals', 'home'],
  ['/breathing', 'home'],
])('%s belongs to the %s tab', (path, tab) => {
  expect(destinations.find((d) => isActive(d.key, path))?.key).toBe(tab);
});

test('the old history route opens Readings', async () => {
  await renderRouter(
    {
      history: HistoryRedirect,
      readings: () => <Text>readings</Text>,
    },
    { initialUrl: '/history' },
  );
  expect(await screen.findByText('readings')).toBeOnTheScreen();
  expect(routerScreen).toHavePathname('/readings');
});

test('the old settings route opens More', async () => {
  await renderRouter(
    {
      settings: SettingsRedirect,
      more: () => <Text>more</Text>,
    },
    { initialUrl: '/settings' },
  );
  expect(await screen.findByText('more')).toBeOnTheScreen();
  expect(routerScreen).toHavePathname('/more');
});
