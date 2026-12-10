import type { ApiClient } from '@/core/network/api-client';
import type { SessionManager } from '@/core/network/session';
import { instant, object, string } from '@/core/network/wire';

export type ConnectRequest = { clientName: string; redirectHost: string; expiresAt: Date };

const path = (handle: string) => `/oauth/requests/${encodeURIComponent(handle)}`;

export function getConnectRequest(api: ApiClient, handle: string): Promise<ConnectRequest> {
  return api.request('GET', path(handle), (body) => {
    const o = object(body, path(handle));
    return {
      clientName: string(o, 'client_name', path(handle)),
      redirectHost: string(o, 'redirect_host', path(handle)),
      expiresAt: instant(o, 'expires_at', path(handle)),
    };
  });
}

const redirectTo = (where: string) => (body: unknown) =>
  string(object(body, where), 'redirect_to', where);

export function approveConnectRequest(
  api: ApiClient,
  handle: string,
  code: string,
): Promise<string> {
  const where = `${path(handle)}/approve`;
  return api.request('POST', where, redirectTo(where), { body: { code } });
}

export function approveWithSession(session: SessionManager, handle: string): Promise<string> {
  const where = `${path(handle)}/approve-session`;
  return session.request('POST', where, redirectTo(where));
}

export function denyConnectRequest(api: ApiClient, handle: string): Promise<string> {
  const where = `${path(handle)}/deny`;
  return api.request('POST', where, redirectTo(where));
}
