import type { SessionManager } from '@/core/network/session';

export function deleteServerAccount(session: SessionManager): Promise<void> {
  return session.request('DELETE', '/v1/me', () => undefined);
}
