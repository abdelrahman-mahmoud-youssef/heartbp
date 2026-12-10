import { fetch } from 'expo/fetch';

// React Native's global fetch cannot read a response as it arrives; expo/fetch can, on every platform.
export const streamFetch: typeof globalThis.fetch = (input, init) =>
  fetch(input as string, init as never) as unknown as Promise<Response>;
