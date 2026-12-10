import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement } from 'react';

import type { Db } from '@/core/db/db';
import ar from '@/core/i18n/ar.json';
import en from '@/core/i18n/en.json';
import type { Language } from '@/core/i18n/language';
import { ApiFailure } from '@/core/network/api-client';
import { SessionManager, type SessionTokens } from '@/core/network/session';
import type { DeviceControl, Services } from '@/core/providers';
import type { ReminderNotifications } from '@/features/medications/data/reminder-notifications';
import { bpReadings } from '@/features/readings/data/tables';

import { createMigratedDb } from '../../../../test/create-test-db';
import { fakeServer, json, noContent, type Call } from '../../../../test/fakes/fake-server';
import { registered } from '../../../../test/fakes/memory-account-store';
import { renderApp } from '../../../../test/render-app';
import { expectAccessible } from '../../../../test/screen-checks';
import { DevicesScreen } from './devices-screen';
import { JoinAccountScreen } from './join-account-screen';
import { LinkCodeScreen } from './link-code-screen';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
}));

const tokens: SessionTokens = {
  patientId: 'patient-1',
  accessToken: 'access-1',
  accessExpiresAt: '2026-11-27T10:15:00Z',
  refreshToken: 'refresh-1',
  refreshExpiresAt: '2026-12-27T10:00:00Z',
};

async function setup(
  ui: ReactElement,
  language: Language,
  handle: (call: Call) => Response | Promise<Response>,
  db?: Db,
) {
  const { api, calls } = fakeServer(handle);
  const session = new SessionManager(api, registered(tokens));
  await session.load();
  const device: DeviceControl = {
    linked: true,
    resetDevice: jest.fn(async () => undefined),
    joinAccount: jest.fn(async () => undefined),
    startAccount: jest.fn(async () => undefined),
  };
  const services = {
    apiClient: api,
    session,
    notifications: {} as ReminderNotifications,
    database:
      db == null ? { status: 'opening' } : { status: 'ready', db: db as never, reset: false },
    retryDatabase: jest.fn(),
    acknowledgeDatabaseReset: jest.fn(),
  } satisfies Services;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 0 } } });
  await renderApp(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>, {
    language,
    services,
    device,
  });
  return { calls, device };
}

const device = (id: string, kind: string | null, current: boolean) => ({
  id,
  kind,
  created_at: '2026-12-01T08:00:00Z',
  last_used_at: '2026-12-03T08:00:00Z',
  current,
});

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.useRealTimers());

describe.each(['ar', 'en'] as const)('in %s', (language) => {
  test('a link code is shown in two groups and counts down to expiry', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-03T08:00:00Z') });
    let issued = 0;
    const { calls } = await setup(<LinkCodeScreen />, language, () => {
      issued += 1;
      return json(201, {
        code: issued === 1 ? 'ABCD1234' : 'WXYZ5678',
        expires_at: '2026-12-03T08:10:00Z',
        expires_in_seconds: 600,
      });
    });

    expect(await screen.findByTestId('link-code')).toHaveTextContent('ABCD 1234');
    expectAccessible('link-code-screen');
    expect(screen.getByTestId('link-code').props.accessibilityLabel).toContain('A B C D 1 2 3 4');
    expect(screen.getByTestId('link-code-expiry')).toHaveTextContent(
      text(language, 'link.expiresIn').replace('{{time}}', '10:00'),
    );
    await act(() => jest.advanceTimersByTimeAsync(61_000));
    expect(screen.getByTestId('link-code-expiry')).toHaveTextContent(
      text(language, 'link.expiresIn').replace('{{time}}', '8:59'),
    );
    await act(() => jest.advanceTimersByTimeAsync(540_000));
    expect(screen.queryByTestId('link-code')).toBeNull();
    expect(screen.getByTestId('link-code-expired')).toHaveTextContent(
      text(language, 'link.codeExpired'),
    );

    await fireEvent.press(screen.getByRole('button', { name: text(language, 'link.newCode') }));
    expect(await screen.findByTestId('link-code')).toHaveTextContent('WXYZ 5678');
    expect(calls.map((c) => [c.method, c.path, c.auth])).toEqual([
      ['POST', '/v1/link-codes', 'Bearer access-1'],
      ['POST', '/v1/link-codes', 'Bearer access-1'],
    ]);
  });

  test('linked devices are listed, and another device can be removed after a confirmation', async () => {
    let removed = false;
    const { calls } = await setup(<DevicesScreen />, language, (call) => {
      if (call.method === 'DELETE') {
        removed = true;
        return noContent();
      }
      return json(200, {
        devices: removed
          ? [device('d1', 'ios', true)]
          : [device('d1', 'ios', true), device('d2', 'web', false)],
      });
    });

    expect(
      await screen.findByText(
        text(language, 'link.thisDevice').replace('{{name}}', text(language, 'link.kindIos')),
      ),
    ).toBeOnTheScreen();
    expectAccessible('devices-screen');
    expect(screen.queryByTestId('remove-d1')).toBeNull();
    await fireEvent.press(
      screen.getByRole('button', {
        name: text(language, 'link.removeNamed').replace(
          '{{name}}',
          text(language, 'link.kindWeb'),
        ),
      }),
    );
    expect(calls.filter((c) => c.method === 'DELETE')).toEqual([]);
    await fireEvent.press(
      screen.getByRole('button', { name: text(language, 'link.removeConfirm') }),
    );

    await waitFor(() => expect(screen.queryByTestId('device-d2')).toBeNull());
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => [c.path, c.auth])).toEqual([
      ['/v1/devices/d2', 'Bearer access-1'],
    ]);
  });

  test('an AI assistant connection is listed by its name and can be removed', async () => {
    const { calls } = await setup(<DevicesScreen />, language, (call) =>
      call.method === 'DELETE'
        ? noContent()
        : json(200, {
            devices: [device('d1', 'ios', true), { ...device('d3', 'mcp', false), name: 'Claude' }],
          }),
    );

    const label = text(language, 'link.kindMcp').replace('{{name}}', '\u2066Claude\u2069');
    expect(await screen.findByText(label)).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', {
        name: text(language, 'link.removeNamed').replace('{{name}}', label),
      }),
    );
    await fireEvent.press(
      screen.getByRole('button', { name: text(language, 'link.removeConfirm') }),
    );
    await waitFor(() =>
      expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([
        '/v1/devices/d3',
      ]),
    );
  });

  test('joining an account warns when this phone holds data, then links with the code', async () => {
    const db = await createMigratedDb();
    db.insert(bpReadings)
      .values({
        id: 'r1',
        systolicMmhg: 132,
        diastolicMmhg: 84,
        pulseBpm: null,
        measuredAt: new Date('2026-12-02T08:00:00Z'),
        timeZone: 'Africa/Cairo',
        source: 'manual',
        note: null,
        createdAt: new Date('2026-12-02T08:00:00Z'),
        updatedAt: new Date('2026-12-02T08:00:00Z'),
      })
      .run();
    const { device: control } = await setup(
      <JoinAccountScreen />,
      language,
      () => json(200, {}),
      db,
    );

    expectAccessible('join-account-screen');
    expect(screen.getByTestId('join-warning')).toHaveTextContent(
      text(language, 'link.joinWarning'),
    );
    await fireEvent.changeText(
      screen.getByLabelText(text(language, 'link.codeField')),
      'abcd-1234',
    );
    await fireEvent.press(screen.getByRole('button', { name: text(language, 'link.joinReplace') }));

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(control.joinAccount).toHaveBeenCalledWith('abcd-1234');
  });

  test('a phone with no data joins without a warning, and a refused code says so', async () => {
    const db = await createMigratedDb();
    const { device: control } = await setup(
      <JoinAccountScreen />,
      language,
      () => json(200, {}),
      db,
    );
    jest
      .mocked(control.joinAccount)
      .mockRejectedValue(new ApiFailure(401, 'link_code_invalid', {}, 'req-1'));

    expect(screen.queryByTestId('join-warning')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText(text(language, 'link.codeField')), 'ABCD1234');
    await fireEvent.press(screen.getByRole('button', { name: text(language, 'link.join') }));

    expect(await screen.findByText(text(language, 'apiErrors.linkCodeInvalid'))).toBeOnTheScreen();
    expect(router.replace).not.toHaveBeenCalled();
  });
});

function text(language: Language, key: string): string {
  const file: unknown = language === 'ar' ? ar : en;
  return key.split('.').reduce<any>((node, part) => node[part], file);
}
