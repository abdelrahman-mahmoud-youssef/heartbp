# Storage, sync, API client and tests: code shapes

Checked on 2026-11-25 against orm.drizzle.team (Expo SQLite pages), docs.expo.dev (sqlite, unit
testing) and the drizzle-orm 0.45.4 package source. Signatures can move between Drizzle releases.
Check the installed version's types before copying.

## Setup

- `drizzle.config.ts`: `{ dialect: 'sqlite', driver: 'expo', schema: './src/core/db/schema.ts', out: './drizzle' }`.
- `metro.config.js` adds `sql` to `resolver.sourceExts`. `babel.config.js` adds
  `["inline-import", { "extensions": [".sql"] }]` (babel-plugin-inline-import, MIT, dev only) so
  migrations are bundled.
- Before the first table: drizzle-kit 0.31 with an empty schema reports "No schema changes" and
  writes only an empty `drizzle/meta/_journal.json`, no `migrations.js`. The foundation therefore
  commits a two-line `drizzle/migrations.js` in drizzle-kit's format (`{ journal, migrations: {} }`);
  drizzle-kit overwrites it with the first table. Running it creates only `__drizzle_migrations`.
  Until then `drizzle()` is called without a `schema` option, and `AppDatabase` is
  `ExpoSQLiteDatabase` without a schema type.
- `npx drizzle-kit generate` writes `drizzle/` with `migrations.js`. Commit it. Never edit a generated
  migration; add a new one.
- `src/core/db/schema.ts` re-exports every feature's tables so drizzle-kit sees one schema.
- Drizzle 0.45 runs the expo driver in SQLite's synchronous mode: transaction callbacks are
  synchronous, and queries inside them end with `.run()`, `.all()` or `.get()`.

## Tables carry units in their names

```ts
export const readings = sqliteTable('readings', {
  id: text('id').primaryKey(),
  systolicMmhg: integer('systolic_mmhg').notNull(),
  diastolicMmhg: integer('diastolic_mmhg').notNull(),
  pulseBpm: integer('pulse_bpm'),
  measuredAt: integer('measured_at', { mode: 'timestamp_ms' }).notNull(),
  utcOffsetMinutes: integer('utc_offset_minutes').notNull(),
  source: text('source', { enum: readingSources }).notNull(),
});

export const syncOutbox = sqliteTable('sync_outbox', {
  seq: integer('seq').primaryKey({ autoIncrement: true }),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  baseVersion: integer('base_version').notNull(),
  failedCode: text('failed_code'),
});
```

Every synced table also has `version` (the server's version of the row, 0 until the server has it),
`updated_at` and `deleted_at`. The outbox records which row changed and the version it was based on;
the push sends the row as it is at push time, so several local edits to one row become one push.

IDs are UUIDv7 generated on the device (time-ordered, so they also sort by creation). They double as
the server's idempotency key. They are created by one function, `newId()` in `core/db/ids.ts`:
`v7({ random: getRandomBytes(16) })` from `uuid` and expo-crypto. `uuid` needs
`crypto.getRandomValues`, which React Native does not provide globally, so the random bytes are always
passed in.

## Opening the database

The database is encrypted with SQLCipher from the first launch. Verified on 2026-11-25 against
docs.expo.dev/versions/latest/sdk/sqlite (SDK 58):

- The expo-sqlite config plugin option `useSQLCipher: true` builds SQLCipher instead of SQLite on
  Android and iOS. It needs a development build (not Expo Go) and a rebuild after changing it.
- `PRAGMA key` must run right after the database is opened, before any other statement.
- If the binary does not include SQLCipher, `PRAGMA key` is silently ignored and the data is stored
  unencrypted. `PRAGMA cipher_version` returns a row only when SQLCipher is present, so the app checks it
  first and refuses to open the database without it.

The code is `mobile/src/core/db/open-database.ts`. Its shape:

```ts
export type AppDatabase = ExpoSQLiteDatabase & { $client: SQLiteDatabase };

export async function openAppDatabase(): Promise<AppDatabase> {
  const keyHex = await databaseKey();          // single-flight: one pending promise per process
  try {
    return openWithKey(keyHex);                // open, unlock(), drizzle(sqlite)
  } catch (error) {
    if (!(error instanceof DatabaseKeyMismatchError)) throw error;
    deleteDatabaseSync(DATABASE_NAME);         // unreadable forever with this key
    return openWithKey(keyHex);
  }
}

export function unlock(sqlite: Pick<SQLiteDatabase, 'getFirstSync' | 'execSync'>, keyHex: string): void {
  if (sqlite.getFirstSync('PRAGMA cipher_version') == null) throw new DatabaseNotEncryptedError();
  sqlite.execSync(`PRAGMA key = "x'${keyHex}'"`);
  // PRAGMA key never fails; the first read does, with "file is not a database", on a wrong key.
  sqlite.getFirstSync('SELECT count(*) FROM sqlite_master');
}
```

- The key is 32 random bytes from expo-crypto, stored hex-encoded in expo-secure-store under one key
  name. `"x'…'"` passes it as a raw key (SQLCipher's documented raw-key form), so SQLCipher skips its
  password key derivation. `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` keeps the key out of iCloud backups
  and readable for background work after the first unlock.
- A failed unlock closes the connection before throwing, so a retry opens a fresh one.
- **Key mismatch.** iOS backs up the database file, but not the key. After a restore to a new phone, or
  a keychain or Keystore reset, the stored key no longer opens the file. Only SQLite's "file is not a
  database" error counts as a mismatch; any other read error is rethrown, so a transient failure can
  never delete data. On a mismatch the file is deleted and a fresh database is created. Data that
  already synced is pulled again; unsynced local data is lost. When the sync slice adds data worth
  losing, `openAppDatabase` also reports the reset so the app can tell the patient.
- Drizzle's expo-sqlite driver wraps the already-unlocked connection, so nothing else changes:
  `useLiveQuery` and `useMigrations` run after `unlock`.
- Under Jest, better-sqlite3 is plain SQLite without SQLCipher. `unlock()` is tested with a fake
  connection: key set first and verified, cipher missing throws, wrong key throws
  `DatabaseKeyMismatchError`, other read errors are rethrown. Real encryption and the reset are checked
  on a development build: open the database file with plain SQLite and expect "file is not a database".

`core/providers.tsx` calls `openAppDatabase()` in an effect and keeps the result as a
`database: { status: 'opening' | 'ready' | 'failed' }` state in the services context, with
`retryDatabase()`, which closes the old connection and opens again. No module exports a database
instance. `enableChangeListener` is what lets `useLiveQuery` re-render when a table changes.

The migration gate (`core/db/migration-gate.tsx`, using `useMigrations(db, migrations)` from
`drizzle-orm/expo-sqlite/migrator`, which returns `{ success, error }`) runs in the `(main)` layout
(onboarding is a route inside it), never in the root layout, so the root Stack and `/emergency` render while the database
opens, while migrations run and after either fails (heartbp-clinical-safety §4). The gate shows a
localized "preparing your data" message while running, and on failure a localized error with retry.
The emergency call button joins that failure screen in the emergency slice. Each gated group also
exports its own `ErrorBoundary`, so a render error in a screen never replaces the root Stack.

## Local write plus outbox in one transaction

```ts
export class ReadingsRepository {
  constructor(private readonly db: Db, private readonly newId: () => string) {}

  recentQuery(limit: number) {
    return this.db.select().from(readings).orderBy(desc(readings.measuredAt)).limit(limit);
  }

  record(input: ValidReading): Reading {
    const reading = { ...input, id: this.newId() };
    this.db.transaction((tx) => {
      tx.insert(readings).values(toRow(reading)).run();
      tx.insert(syncOutbox).values({ entity: 'reading', entityId: reading.id, baseVersion: 0 }).run();
    });
    return reading;
  }
}
```

`ValidReading` can only be built by the entry validator (heartbp-clinical-safety §6). The repository
does not check it again.

## Reading from SQLite into the UI

```ts
export function useRecentReadings(limit: number) {
  const { readingsRepository } = useServices();
  return useLiveQuery(readingsRepository.recentQuery(limit), [limit]);
}
```

`useLiveQuery` (from `drizzle-orm/expo-sqlite`) returns `{ data, error, updatedAt }`. Its second
argument is the dependency list and defaults to `[]`, so pass every value the query uses. In 0.45 it
listens for changes to the query's `FROM` table only: a query that joins another table does not re-run
when only the joined table changes. Read joined data with a second live query, or re-run explicitly
after a write to it.

## A screen hook

```ts
export function useRecordReading() {
  const { readingsRepository, syncEngine } = useServices();
  const [errors, setErrors] = useState<ReadingFieldErrors>({});

  const submit = (raw: RawReadingInput): Reading | undefined => {
    const result = validateReading(raw);
    if (!result.ok) {
      setErrors(result.errors);
      return undefined;
    }
    const saved = readingsRepository.record(result.value);
    syncEngine.kick();
    return saved;
  };

  return { submit, errors };
}
```

`useServices()` reads one context built in `core/providers.tsx`. It holds the `ApiClient`, the database
state with `retryDatabase()`, and, as features arrive, the repositories, the `SyncEngine` and the
platform adapters, all created once. Tests pass their own object through `ServicesProvider`.

## Sync engine

The rules are in heartbp-conventions (Data architecture); this is the device side.

- **Push.** Collects the outbox in `seq` order, sends each changed row with its `base_version` in one
  `POST /v1/sync/push` batch (`{"changes": [{"entity", "base_version", "row"}]}`, entities `medication`,
  `medication_schedule`, `dose_event`, at most 500), and applies the response in one transaction. Each
  result carries the `id` that was sent and a `status`:
  - `applied`: store the returned row (its `version`) and delete the row's outbox entries.
  - `conflict`: replace the local row with the returned server copy and delete its outbox entries.
  - `rejected` with a `code` (`not_found`, `slot_immutable`): set `failed_code` and keep the entries.
  A dose event whose slot the server already holds under another ID comes back with the stored row's
  `id`: the device replaces its row with that one. Pushing the same rows again after a lost response is
  harmless: the server answers `conflict` with the rows it already stored.
- **Pull.** `GET /v1/sync/pull?since=<cursor>` page by page (`{"changes": [{"entity", "row"}],
  "next_cursor", "has_more"}`, 500 rows a page). Each page is applied in one transaction
  (upsert by ID, tombstones set `deleted_at`), and the stored cursor advances in that same transaction,
  so a crash mid-pull never skips changes. A pulled row never writes to the outbox. A local row that
  still has outbox entries is kept and pushed again on the next run; the server then decides with the
  conflict rules.
- After every pull the reminder scheduler refills the window from the local copy.

  | Response | Action |
  |---|---|
  | 2xx | apply as above |
  | 401 | `SessionManager` renews the session once and retries (see below). If that fails, the run ends in its error state and retries later |
  | 429, 5xx, timeout, no network | stop the run and retry later with backoff |
  | other 4xx on push | set `failed_code` on the outbox rows, keep them, and show them on the sync status screen |

  A failed row is never dropped silently. It does not block rows for other records. Later rows for the
  same `entity_id` wait behind it, because they may depend on it.
- One class with one `run(): Promise<void>`, guarded so only one run is active. `kick()` starts a run if
  none is active, or asks the active run to go once more. No background fetch task until a measured need
  exists.
- A refresh failure caused by the network changes nothing. Only a 401 or 403 from the refresh call
  clears the tokens, and the device secret then gets a new session (`POST /v1/auth/device/session`).
  If that fails too, local data is kept and the run retries later; nothing is wiped. (KeepComing's
  refresh cleared the session on any error, network failures included; that is not reused.)
- **Delete my data** closes the database, deletes the database file (`deleteDatabaseSync`) and its key
  from SecureStore, and deletes the device account. The outbox lives in the same file, so it goes with
  it.

## API client

The shape follows Qistak's client: typed errors, an AbortController timeout (20 s reads, 60 s writes),
and retry with backoff and jitter only for GETs on network errors or 502/503/504. Writes are retried by
the sync engine through the idempotency key, never by the client. The code is
`mobile/src/core/network/api-client.ts`.

```ts
const client = new ApiClient(apiBaseUrl(), currentLanguage);
const session = new SessionManager(client, new SecureAccountStore());
const page = await session.request('GET', `/v1/sync/pull?since=${since}`, decodePullPage);
```

- `request(method, path, decode, { body, signal })`. Pass TanStack Query's `signal`, so unmounting or
  `cancelQueries` aborts the fetch and any pending retry.
- Headers: `Accept: application/json`, `Accept-Language` from the current language, and
  `Content-Type: application/json` only when there is a body. `SessionManager.request` passes the
  access token, which the client sends as `Authorization: Bearer`.
- The base URL comes from `extra.apiBaseUrl`, set and validated in `app.config.ts`
  (`resolveApiBaseUrl`): EAS builds require `HEARTBP_API_BASE_URL` with https; local runs default to
  `http://localhost:8080`. The EAS `development` and `preview` environments set it to the staging API;
  `production` has none until a production backend exists, so a production build fails at config.

`readJson` parses the body only when `Content-Type` is `application/json` and returns `undefined`
otherwise or when parsing fails. A proxy's HTML 502 therefore becomes `ApiFailure` with status 502 and
code `unknown`, which the sync engine treats as a 5xx and retries later.

- `ApiFailure` holds `status`, `code`, `fields` and `requestId` from the error shape
  `{"error": {"code", "message", "fields", "request_id"}}`. Callers switch on `code`. The UI maps `code`
  to a translation key in one place, `core/network/error-messages.ts`.
- Each DTO has a hand-written `decode` function that checks the shape and throws
  `new ApiFormatError(path)`. The message names the endpoint only, never the payload, so raw health
  data never reaches a log. This is the one validation point for server data.
- Single-flight session calls: register, session and refresh share one pending promise in
  `SessionManager` (`once()`, cleared when it settles), so concurrent 401s or first requests make one
  call.

## Test harness

`test/render-app.tsx` renders a component inside a safe-area provider and the `ThemeProvider`, after
switching the i18n instance to the requested language:

```tsx
await renderApp(<HomeScreen />, { language: 'ar' });
```

React Native Testing Library 14's `render` is async, so `renderApp` is always awaited. Tests that need
services wrap the component in `ServicesProvider` with a hand-built `Services` object (see
`migration-gate.test.tsx`). The harness grows a services option when the first feature needs one.

`test/create-test-db.ts` opens `new Database(':memory:')` from better-sqlite3 and wraps it with
`drizzle(sqlite)` from `drizzle-orm/better-sqlite3`. `migrations.test.ts` runs the app's own bundle
(`drizzle/migrations.js`) through the same expo-sqlite `migrate()` the app uses, on that in-memory
database. better-sqlite3 is imported only under `test/`, never from `src/`, so it never reaches the
app bundle. `useLiveQuery` does not re-run under Jest (no change events), so a test that writes and then
expects new data on screen re-renders explicitly or asserts on the repository. Native RTL cannot be
switched inside Jest: the direction decision is tested through `applyLayoutDirection` with a fake
`I18nManager`, and screens are checked for logical layout properties.

```ts
test('records a reading and queues it for sync', () => {
  const { db } = createTestDb();
  const repo = new ReadingsRepository(db, () => fixedId);

  repo.record(validReading);

  expect(db.select().from(readings).all()).toHaveLength(1);
  expect(db.select().from(syncOutbox).all()).toEqual([expect.objectContaining({ entityId: fixedId, baseVersion: 0 })]);
});
```
