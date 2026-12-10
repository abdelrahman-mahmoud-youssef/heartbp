import { ApiFormatError } from '@/core/network/api-client';
import type { SessionManager } from '@/core/network/session';
import { boolean, instant, integer, nullableString, object, string } from '@/core/network/wire';

const LINK_CODES_PATH = '/v1/link-codes';
const DEVICES_PATH = '/v1/devices';

export type LinkCode = { code: string; expiresInSeconds: number };

export type LinkedDevice = {
  id: string;
  kind: string | null;
  name: string | null;
  createdAt: Date;
  lastUsedAt: Date;
  current: boolean;
};

const noContent = () => undefined;

export function deleteServerAccount(session: SessionManager): Promise<void> {
  return session.request('DELETE', '/v1/me', noContent);
}

export function issueLinkCode(session: SessionManager): Promise<LinkCode> {
  return session.request('POST', LINK_CODES_PATH, (body) => {
    const o = object(body, LINK_CODES_PATH);
    return {
      code: string(o, 'code', LINK_CODES_PATH),
      expiresInSeconds: integer(o, 'expires_in_seconds', LINK_CODES_PATH),
    };
  });
}

export function listDevices(session: SessionManager): Promise<LinkedDevice[]> {
  return session.request('GET', DEVICES_PATH, (body) => {
    const list = object(body, DEVICES_PATH).devices;
    if (!Array.isArray(list)) throw new ApiFormatError(DEVICES_PATH);
    return list.map((item) => {
      const o = object(item, DEVICES_PATH);
      return {
        id: string(o, 'id', DEVICES_PATH),
        kind: nullableString(o, 'kind', DEVICES_PATH),
        name: 'name' in o ? nullableString(o, 'name', DEVICES_PATH) : null,
        createdAt: instant(o, 'created_at', DEVICES_PATH),
        lastUsedAt: instant(o, 'last_used_at', DEVICES_PATH),
        current: boolean(o, 'current', DEVICES_PATH),
      };
    });
  });
}

export function removeDevice(session: SessionManager, id: string): Promise<void> {
  return session.request('DELETE', `${DEVICES_PATH}/${encodeURIComponent(id)}`, noContent);
}
