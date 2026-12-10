import { ApiFailure, NetworkError } from './api-client';
import { SessionEndedError } from './session';

const byCode = {
  rate_limited: 'apiErrors.rateLimited',
  device_unknown: 'apiErrors.accountUnreachable',
  link_code_invalid: 'apiErrors.linkCodeInvalid',
  authorization_request_invalid: 'apiErrors.connectExpired',
  current_device: 'apiErrors.currentDevice',
  refresh_invalid: 'apiErrors.sessionEnded',
  unauthorized: 'apiErrors.sessionEnded',
  validation_failed: 'apiErrors.validationFailed',
  malformed_request: 'apiErrors.unknown',
  not_found: 'apiErrors.unknown',
  method_not_allowed: 'apiErrors.unknown',
  internal: 'apiErrors.serverUnavailable',
  dependency_unavailable: 'apiErrors.serverUnavailable',
} as const;

export type ErrorMessage = {
  key: (typeof byCode)[keyof typeof byCode] | 'apiErrors.network';
  requestId?: string;
};

export function errorMessage(error: unknown): ErrorMessage {
  if (error instanceof NetworkError) return { key: 'apiErrors.network' };
  if (error instanceof SessionEndedError) return { key: 'apiErrors.sessionEnded' };
  if (error instanceof ApiFailure) {
    const key = byCode[error.code as keyof typeof byCode] ?? 'apiErrors.unknown';
    return { key, requestId: error.requestId };
  }
  return { key: 'apiErrors.unknown' };
}
