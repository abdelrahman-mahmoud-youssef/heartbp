import { ApiFormatError } from './api-client';

export type WireObject = Record<string, unknown>;

export function object(value: unknown, path: string): WireObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiFormatError(path);
  }
  return value as WireObject;
}

export function string(o: WireObject, key: string, path: string): string {
  const value = o[key];
  if (typeof value !== 'string') throw new ApiFormatError(path);
  return value;
}

export function nullableString(o: WireObject, key: string, path: string): string | null {
  return o[key] == null ? null : string(o, key, path);
}

export function integer(o: WireObject, key: string, path: string): number {
  const value = o[key];
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new ApiFormatError(path);
  return value;
}

export function boolean(o: WireObject, key: string, path: string): boolean {
  const value = o[key];
  if (typeof value !== 'boolean') throw new ApiFormatError(path);
  return value;
}

// The server sends microseconds; ECMAScript only specifies parsing up to milliseconds.
export function instant(o: WireObject, key: string, path: string): Date {
  const date = new Date(string(o, key, path).replace(/(\.\d{3})\d+/, '$1'));
  if (Number.isNaN(date.getTime())) throw new ApiFormatError(path);
  return date;
}

export function nullableInstant(o: WireObject, key: string, path: string): Date | null {
  return o[key] == null ? null : instant(o, key, path);
}

export function wireInstant(date: Date | null): string | null {
  return date == null ? null : date.toISOString();
}
