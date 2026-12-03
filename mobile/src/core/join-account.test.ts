import { ApiFailure } from '@/core/network/api-client';
import type { DeviceAccount } from '@/core/network/session';

import { joinAccount } from './join-account';

const linked: DeviceAccount = { secret: 'new-secret', patientId: 'patient-2', tokens: null };

function steps(linkTo: () => Promise<DeviceAccount>) {
  const calls: string[] = [];
  return {
    calls,
    session: {
      linkTo: jest.fn(async () => {
        calls.push('link');
        return linkTo();
      }),
      suspend: jest.fn(() => void calls.push('suspend')),
      replace: jest.fn(
        async (account: DeviceAccount) => void calls.push(`store ${account.patientId}`),
      ),
    },
    clearDevice: jest.fn(async () => void calls.push('clear')),
    resetDatabase: jest.fn(async (beforeReopen: () => Promise<void>) => {
      calls.push('delete database');
      await beforeReopen();
      calls.push('reopen');
    }),
  };
}

test('the old copy is deleted before the linked account is stored', async () => {
  const s = steps(async () => linked);

  await joinAccount('ABCD EFGH', s);

  expect(s.session.linkTo).toHaveBeenCalledWith('ABCD EFGH');
  expect(s.calls).toEqual([
    'link',
    'suspend',
    'clear',
    'delete database',
    'store patient-2',
    'reopen',
  ]);
});

test('a refused code leaves the phone as it was', async () => {
  const s = steps(async () => {
    throw new ApiFailure(401, 'link_code_invalid', {}, 'req-1');
  });

  await expect(joinAccount('ABCD EFGH', s)).rejects.toBeInstanceOf(ApiFailure);

  expect(s.calls).toEqual(['link']);
});
