import { ApiFormatError, type ApiClient } from '@/core/network/api-client';
import { decodeSession, type SessionManager, type SessionTokens } from '@/core/network/session';

const REQUEST_PATH = '/v1/auth/otp/request';
const VERIFY_PATH = '/v1/auth/otp/verify';

export type CodeRequested = { resendAfterSeconds: number };

function decodeCodeRequested(body: unknown): CodeRequested {
  const seconds = (body as { resend_after_seconds?: unknown } | undefined)?.resend_after_seconds;
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    throw new ApiFormatError(REQUEST_PATH);
  }
  return { resendAfterSeconds: seconds };
}

const noContent = () => undefined;

export class AccountApi {
  constructor(
    private readonly api: ApiClient,
    private readonly session: SessionManager,
  ) {}

  requestCode(phone: string, region: string): Promise<CodeRequested> {
    return this.api.request('POST', REQUEST_PATH, decodeCodeRequested, {
      body: { phone, region },
    });
  }

  verifyCode(phone: string, region: string, code: string): Promise<SessionTokens> {
    return this.api.request('POST', VERIFY_PATH, decodeSession(VERIFY_PATH), {
      body: { phone, region, code },
    });
  }

  logout(): Promise<void> {
    return this.session.request('POST', '/v1/auth/logout', noContent);
  }

  deleteAccount(): Promise<void> {
    return this.session.request('DELETE', '/v1/me', noContent);
  }
}
