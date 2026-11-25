# Storage, sync, API client and tests: code shapes

Checked on 2026-11-25 against orm.drizzle.team (Expo SQLite pages), docs.expo.dev (sqlite, unit
testing) and the drizzle-orm 0.45.4 package source. Signatures can move between Drizzle releases.
Check the installed version's types before copying.

## Setup

- `drizzle.config.ts`: `{ dialect: 'sqlite', driver: 'expo', schema: './src/core/db/schema.ts', out: './drizzle' }`.
- `metro.config.js` adds `sql` to `resolver.sourceExts`. `babel.config.js` adds
  `["inline-import", { "extensions": [".sql"] }]` (babel-plugin-inline-import, MIT, dev only) so
  migrations are bundled.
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
  source: text('source', { enum: ['manual', 'cuff', 'healthKit', 'healthConnect'] }).notNull(),
  deviceStatus: text('device_status'),
});

export const syncOutbox = sqliteTable('sync_outbox', {
  seq: integer('seq').primaryKey({ autoIncrement: true }),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  operation: text('operation', { enum: ['create', 'update', 'delete'] }).notNull(),
  payload: text('payload').notNull(),
  attempts: integer('attempts').notNull().default(0),
  failedCode: text('failed_code'),
});
```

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

```ts
export type Db = BaseSQLiteDatabase<'sync', unknown, typeof schema>;

export async function openAppDatabase(): Promise<Db> {
  const key = await databaseKey();
  const sqlite = SQLite.openDatabaseSync('heartbp.db', { enableChangeListener: true });
  unlock(sqlite, key);
  return drizzle(sqlite, { schema });
}

export function unlock(sqlite: Pick<SQLiteDatabase, 'getFirstSync' | 'execSync'>, keyHex: string): void {
  if (sqlite.getFirstSync('PRAGMA cipher_version') == null) {
    throw new DatabaseNotEncryptedError();
  }
  sqlite.execSync(`PRAGMA key = "x'${keyHex}'"`);
}

async function databaseKey(): Promise<string> {
  const stored = await SecureStore.getItemAsync(DATABASE_KEY);
  if (stored != null) return stored;
  const created = bytesToHex(getRandomBytes(32));
  await SecureStore.setItemAsync(DATABASE_KEY, created, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
  return created;
}
```

- The key is 32 random bytes from expo-crypto, stored hex-encoded in expo-secure-store under one key
  name. `"x'…'"` passes it as a raw key, so SQLCipher skips its password key derivation.
  `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` keeps it out of iCloud backups and readable for background work
  after the first unlock.
- Drizzle's expo-sqlite driver wraps the already-unlocked connection, so nothing else changes:
  `drizzle(sqlite)`, `useLiveQuery` and `useMigrations` all run after `unlock`.
- If SecureStore loses the key (iOS keychain reset, Android Keystore invalidated), the database cannot be
  opened. The app then deletes the local database and starts a fresh one; data that already synced is
  pulled again, and unsynced local data is lost. The migration-failure screen explains this.
- Under Jest, better-sqlite3 is plain SQLite without SQLCipher. Repository and migration tests use an
  unencrypted in-memory database; `unlock()` is tested with a fake connection (cipher present: key set
  first; cipher missing: throws). Real encryption is checked on a development build: open the database
  file with plain SQLite and expect "file is not a database".

`core/providers.tsx` calls `openAppDatabase()` once and builds the repositories from it. No module
exports a database instance. `enableChangeListener` is what lets `useLiveQuery` re-render when a table
changes.

The migration gate (`useMigrations(db, migrations)` from `drizzle-orm/expo-sqlite/migrator`, which
returns `{ success, error }`) runs in the `(onboarding)` and `(tabs)` layouts, never in the root
layout, so the root Stack and `/emergency` render while migrations run or after they fail
(heartbp-clinical-safety §4). The gate shows the splash while running, and on failure a localized
error with retry and the emergency call button.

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
      tx.insert(syncOutbox).values({
        entity: 'reading',
        entityId: reading.id,
        operation: 'create',
        payload: JSON.stringify(toDto(reading)),
      }).run();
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

`useServices()` reads one context built in `core/providers.tsx`. It holds the repositories, the
`SyncEngine`, the `ApiClient` and the platform adapters, created once. Tests pass their own object.

## Sync engine

- Drains `sync_outbox` ordered by `seq`. On success it deletes the row.

  | Response | Action |
  |---|---|
  | 2xx | delete the outbox row |
  | 409 with `code == already_exists` | delete the row, because the server already has this UUID |
  | 409 with any other code | mark failed, then pull and resolve with the conflict policy |
  | 401 | refresh the session once and retry. If that fails, stop and ask the patient to sign in |
  | 429, 5xx, timeout, no network | stop the run and retry later with backoff |
  | other 4xx | set `failed_code`, keep the row, and show it in a settings screen |

  A failed row is never dropped silently. It does not block rows for other records. Later rows for the
  same `entity_id` wait behind it, because they may depend on it.
- Pull runs after push. It upserts server-owned tables (targets, schedules) and advances the stored
  `updated_since` cursor. When medication schedules change, reminders are rescheduled.
- One class with one `run(): Promise<void>`, guarded so only one run is active. `kick()` starts a run if
  none is active. No background fetch task until a measured need exists.
- A refresh failure caused by the network is not a sign-out. Only a 401 or 403 from the refresh call
  ends the session. (KeepComing's refresh cleared the session on any error, network failures included;
  that is not reused.)

## API client

The shape follows Qistak's client: typed errors, an AbortController timeout (20 s reads, 60 s writes),
and retry with backoff and jitter only for GETs on network errors or 502/503/504. Writes are retried by
the sync engine through the idempotency key, never by the client.

```ts
export class ApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly session: Session,
    private readonly language: () => 'ar' | 'en',
  ) {}

  async request<T>(method: Method, path: string, decode: (body: unknown) => T, body?: unknown): Promise<T> {
    const res = await fetchWithTimeout(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await this.session.accessToken()}`,
        'Accept-Language': this.language(),
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await readJson(res);
    if (!res.ok) throw ApiFailure.from(res.status, json);
    return decode(json);
  }
}
```

`readJson` parses the body only when `Content-Type` is `application/json` and returns `undefined`
otherwise or when parsing fails. A proxy's HTML 502 therefore becomes `ApiFailure` with status 502 and
code `unknown`, which the sync engine treats as a 5xx and retries later.

- `ApiFailure` holds `status`, `code`, `fields` and `requestId` from the error shape
  `{"error": {"code", "message", "fields", "request_id"}}`. Callers switch on `code`. The UI maps `code`
  to a translation key in one place, `core/network/error-messages.ts`.
- Each DTO has a hand-written `decode` function that checks the shape and throws
  `new ApiFormatError(path)`. The message names the endpoint only, never the payload, so raw health
  data never reaches a log. This is the one validation point for server data.
- Single-flight token refresh: concurrent 401s share one pending refresh promise
  (`pendingRefresh ??= refresh()`, cleared when it settles), and the refresh call has its own timeout.

## Test harness

`test/render-app.tsx` renders a component inside the real providers with test doubles:

```ts
export function renderApp(ui: ReactElement, opts: { locale?: 'ar' | 'en'; services?: Partial<Services> } = {}) {
  const db = createTestDb();
  const services = { ...createServices(db, fakeApiClient()), ...opts.services };
  void i18n.changeLanguage(opts.locale ?? 'ar');
  return render(
    <ServicesProvider value={services}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ThemeProvider>{ui}</ThemeProvider>
      </QueryClientProvider>
    </ServicesProvider>,
  );
}
```

`createTestDb()` opens `new Database(':memory:')` from better-sqlite3, wraps it with
`drizzle(sqlite, { schema })` from `drizzle-orm/better-sqlite3` and applies the same `drizzle/`
migrations with `migrate()` from `drizzle-orm/better-sqlite3/migrator`. `useLiveQuery` does not re-run
here (no change events under Jest), so a test that writes and then expects new data on screen
re-renders explicitly or asserts on the repository. Native RTL cannot be switched inside Jest. Direction-dependent logic is tested through the `direction` value the i18n module exposes,
and layouts are checked for logical properties in review.

```ts
test('records a reading and queues it for sync', () => {
  const db = createTestDb();
  const repo = new ReadingsRepository(db, () => fixedId);

  repo.record(validReading);

  expect(db.select().from(readings).all()).toHaveLength(1);
  expect(db.select().from(syncOutbox).all()).toEqual([expect.objectContaining({ entityId: fixedId, operation: 'create' })]);
});
```
