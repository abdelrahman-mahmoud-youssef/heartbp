import type { DeviceAccount, SessionManager } from '@/core/network/session';

type JoinSteps = {
  session: Pick<SessionManager, 'linkTo' | 'createAccount' | 'suspend' | 'replace'>;
  clearDevice: () => Promise<void>;
  resetDatabase: (beforeReopen: () => Promise<void>) => Promise<void>;
};

// The new account is stored only after the old copy is gone, so the old outbox can never reach it.
// If the app stops half way, it reopens on its old account with an empty copy and pulls again.
async function adopt(account: DeviceAccount, steps: JoinSteps): Promise<void> {
  steps.session.suspend();
  await steps.clearDevice();
  await steps.resetDatabase(() => steps.session.replace(account));
}

export async function joinAccount(code: string, steps: JoinSteps): Promise<void> {
  await adopt(await steps.session.linkTo(code), steps);
}

export async function startAccount(steps: JoinSteps): Promise<void> {
  await adopt(await steps.session.createAccount(), steps);
}
