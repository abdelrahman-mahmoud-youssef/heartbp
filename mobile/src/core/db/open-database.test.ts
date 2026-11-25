import {
  bytesToHex,
  DatabaseKeyMismatchError,
  DatabaseNotEncryptedError,
  unlock,
} from './open-database';

const KEY = 'ab'.repeat(32);

function fakeConnection({
  cipherVersion = '4.6.1 community',
  readError,
}: { cipherVersion?: string | null; readError?: Error } = {}) {
  const calls: string[] = [];
  const connection = {
    getFirstSync: ((source: string) => {
      calls.push(source);
      if (source === 'PRAGMA cipher_version') {
        return cipherVersion == null ? null : { cipher_version: cipherVersion };
      }
      if (readError != null) throw readError;
      return { 'count(*)': 0 };
    }) as never,
    execSync: (source: string) => void calls.push(source),
  };
  return { connection, calls };
}

test('with SQLCipher, the key is set before any other statement and then verified', () => {
  const { connection, calls } = fakeConnection();

  unlock(connection, KEY);

  expect(calls).toEqual([
    'PRAGMA cipher_version',
    `PRAGMA key = "x'${KEY}'"`,
    'SELECT count(*) FROM sqlite_master',
  ]);
});

test('without SQLCipher, it refuses to open and never sends the key', () => {
  const { connection, calls } = fakeConnection({ cipherVersion: null });

  expect(() => unlock(connection, KEY)).toThrow(DatabaseNotEncryptedError);
  expect(calls).toEqual(['PRAGMA cipher_version']);
});

test('a key that does not open the file is reported as a key mismatch', () => {
  const { connection } = fakeConnection({ readError: new Error('file is not a database') });

  expect(() => unlock(connection, KEY)).toThrow(DatabaseKeyMismatchError);
});

test('any other read failure is not treated as a key mismatch', () => {
  const { connection } = fakeConnection({ readError: new Error('database is locked') });

  expect(() => unlock(connection, KEY)).toThrow('database is locked');
});

test('the raw key is 64 lowercase hex characters for 32 bytes', () => {
  const hex = bytesToHex(Uint8Array.from({ length: 32 }, (_, i) => i * 8));

  expect(hex).toMatch(/^[0-9a-f]{64}$/);
  expect(hex.slice(0, 6)).toBe('000810');
});
