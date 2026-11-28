import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import {
  deleteDatabaseSync,
  openDatabaseSync,
  type SQLiteDatabase,
  type SQLiteOpenOptions,
} from 'expo-sqlite';

import * as schema from './schema';

export type AppDatabase = ExpoSQLiteDatabase<typeof schema> & { $client: SQLiteDatabase };

const DATABASE_NAME = 'heartbp.db';
const KEY_NAME = 'heartbp.databaseKey';

export class DatabaseNotEncryptedError extends Error {
  constructor() {
    super('SQLCipher is not in this build; refusing to open the database unencrypted');
    this.name = 'DatabaseNotEncryptedError';
  }
}

export class DatabaseKeyMismatchError extends Error {
  constructor() {
    super('the stored key does not open the database file');
    this.name = 'DatabaseKeyMismatchError';
  }
}

export async function openAppDatabase(): Promise<{ db: AppDatabase; reset: boolean }> {
  const keyHex = await databaseKey();
  try {
    return { db: openWithKey(keyHex), reset: false };
  } catch (error) {
    if (!(error instanceof DatabaseKeyMismatchError)) throw error;
    // The file was written with a key this device no longer has (keychain reset, restore to a new
    // phone), so it can never be read again. Start an empty database; synced data is pulled again.
    deleteDatabaseSync(DATABASE_NAME);
    return { db: openWithKey(keyHex), reset: true };
  }
}

// A background task gets its own connection: expo-sqlite shares one per file, and closing a shared
// connection would close the app's. It never creates a key or resets the file either.
export async function openAppDatabaseInBackground(): Promise<AppDatabase | null> {
  const keyHex = await SecureStore.getItemAsync(KEY_NAME);
  return keyHex == null ? null : openWithKey(keyHex, { useNewConnection: true });
}

function openWithKey(
  keyHex: string,
  options: SQLiteOpenOptions = { enableChangeListener: true },
): AppDatabase {
  const sqlite = openDatabaseSync(DATABASE_NAME, options);
  try {
    unlock(sqlite, keyHex);
  } catch (error) {
    sqlite.closeSync();
    throw error;
  }
  return drizzle(sqlite, { schema });
}

// Without SQLCipher in the binary, PRAGMA key is silently ignored and data is stored in plain text.
// PRAGMA key itself never fails, so the first read is what reveals a wrong key.
export function unlock(
  sqlite: Pick<SQLiteDatabase, 'getFirstSync' | 'execSync'>,
  keyHex: string,
): void {
  if (sqlite.getFirstSync('PRAGMA cipher_version') == null) {
    throw new DatabaseNotEncryptedError();
  }
  sqlite.execSync(`PRAGMA key = "x'${keyHex}'"`);
  try {
    sqlite.getFirstSync('SELECT count(*) FROM sqlite_master');
  } catch (error) {
    if (error instanceof Error && /file is not a database/i.test(error.message)) {
      throw new DatabaseKeyMismatchError();
    }
    throw error;
  }
}

let pendingKey: Promise<string> | undefined;

// Sign-out and account deletion: the caller closes the connection first.
export async function deleteAppDatabase(): Promise<void> {
  deleteDatabaseSync(DATABASE_NAME);
  pendingKey = undefined;
  await SecureStore.deleteItemAsync(KEY_NAME);
}

function databaseKey(): Promise<string> {
  pendingKey ??= loadOrCreateKey().catch((error: unknown) => {
    pendingKey = undefined;
    throw error;
  });
  return pendingKey;
}

async function loadOrCreateKey(): Promise<string> {
  const stored = await SecureStore.getItemAsync(KEY_NAME);
  if (stored != null) return stored;
  const created = bytesToHex(getRandomBytes(32));
  await SecureStore.setItemAsync(KEY_NAME, created, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
  return created;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
