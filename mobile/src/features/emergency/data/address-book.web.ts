import type { Picked } from './address-book';

export type { Picked } from './address-book';

export async function pickFromAddressBook(): Promise<Picked> {
  return { status: 'cancelled' };
}
