import { fireEvent, screen } from '@testing-library/react-native';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { Text } from 'react-native';

import i18n from '@/core/i18n/i18n';
import type { ApiClient } from '@/core/network/api-client';
import type { SessionManager } from '@/core/network/session';
import { ServicesProvider, type Services } from '@/core/providers';

import { renderApp } from '../../../test/render-app';
import { MigrationGate } from './migration-gate';
import type { AppDatabase } from './open-database';

jest.mock('drizzle-orm/expo-sqlite/migrator', () => ({ useMigrations: jest.fn() }));
const mockedUseMigrations = jest.mocked(useMigrations);

function renderGate(database: Services['database'], retryDatabase = jest.fn()) {
  const services: Services = {
    apiClient: {} as ApiClient,
    session: {} as SessionManager,
    database,
    retryDatabase,
  };
  return renderApp(
    <ServicesProvider value={services}>
      <MigrationGate>
        <Text>app content</Text>
      </MigrationGate>
    </ServicesProvider>,
    { language: 'en' },
  );
}

const readyDb = { status: 'ready', db: {} as AppDatabase } as const;

test('while the database opens, it says so and hides the app', async () => {
  await renderGate({ status: 'opening' });

  expect(screen.getByText(i18n.t('database.opening'))).toBeOnTheScreen();
  expect(screen.queryByText('app content')).toBeNull();
});

test('when opening fails, it explains and offers a retry', async () => {
  const retry = jest.fn();
  await renderGate({ status: 'failed', error: new Error('x') }, retry);

  expect(screen.getByText(i18n.t('database.failed'))).toBeOnTheScreen();
  fireEvent.press(screen.getByRole('button', { name: i18n.t('common.retry') }));
  expect(retry).toHaveBeenCalledTimes(1);
});

test('when migrations fail, it explains and offers a retry', async () => {
  mockedUseMigrations.mockReturnValue({ success: false, error: new Error('bad migration') });
  const retry = jest.fn();
  await renderGate(readyDb, retry);

  expect(screen.getByText(i18n.t('database.failed'))).toBeOnTheScreen();
  fireEvent.press(screen.getByRole('button', { name: i18n.t('common.retry') }));
  expect(retry).toHaveBeenCalledTimes(1);
  expect(screen.queryByText('app content')).toBeNull();
});

test('while migrations run, the app stays hidden', async () => {
  mockedUseMigrations.mockReturnValue({ success: false, error: undefined });
  await renderGate(readyDb);

  expect(screen.getByText(i18n.t('database.opening'))).toBeOnTheScreen();
  expect(screen.queryByText('app content')).toBeNull();
});

test('after migrations succeed, the app renders', async () => {
  mockedUseMigrations.mockReturnValue({ success: true, error: undefined });
  await renderGate(readyDb);

  expect(screen.getByText('app content')).toBeOnTheScreen();
});

test('the retry button meets the touch-target token', async () => {
  await renderGate({ status: 'failed', error: new Error('x') });

  const button = screen.getByRole('button', { name: i18n.t('common.retry') });
  const style = Object.assign({}, ...[button.props.style].flat(Infinity));
  expect(style.minHeight).toBeGreaterThanOrEqual(48);
});
