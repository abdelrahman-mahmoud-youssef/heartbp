import { getRandomBytes } from 'expo-crypto';
import { v7 } from 'uuid';

// React Native has no global crypto.getRandomValues, which uuid needs, so the bytes are passed in.
export function newId(): string {
  return v7({ random: getRandomBytes(16) });
}
