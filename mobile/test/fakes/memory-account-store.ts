import type { AccountStore, DeviceAccount, SessionTokens } from '@/core/network/session';

export class MemoryAccountStore implements AccountStore {
  constructor(public account: DeviceAccount | null = null) {}
  load = async () => this.account;
  save = async (account: DeviceAccount) => void (this.account = account);
  clear = async () => void (this.account = null);
}

export function registered(tokens: SessionTokens): MemoryAccountStore {
  return new MemoryAccountStore({ secret: 'device-secret-1', patientId: tokens.patientId, tokens });
}
