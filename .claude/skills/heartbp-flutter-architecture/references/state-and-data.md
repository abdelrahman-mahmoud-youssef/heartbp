# State, storage and sync: code shapes

Checked against riverpod.dev (3.x), drift.simonbinder.eu (2.35) and pub.dev on 2026-11-21.

## Drift tables carry units in their names

```dart
class Readings extends Table {
  TextColumn get id => text()();
  IntColumn get systolicMmhg => integer()();
  IntColumn get diastolicMmhg => integer()();
  IntColumn get pulseBpm => integer().nullable()();
  DateTimeColumn get measuredAt => dateTime()();
  TextColumn get source => textEnum<ReadingSource>()();
  TextColumn get deviceStatus => text().nullable()();

  @override
  Set<Column> get primaryKey => {id};
}

class SyncOutbox extends Table {
  IntColumn get seq => integer().autoIncrement()();
  TextColumn get entity => text()();
  TextColumn get entityId => text()();
  TextColumn get operation => textEnum<SyncOperation>()();
  TextColumn get payload => text()();
  IntColumn get attempts => integer().withDefault(const Constant(0))();
}
```

IDs are UUIDv7 generated on the device (time-ordered, so they also sort by creation). They double as
the server idempotency key. The `uuid` package is pending the user's approval (see heartbp-conventions).

## Opening the database

```dart
@DriftDatabase(tables: [Readings, SyncOutbox, /* … */])
class AppDatabase extends _$AppDatabase {
  AppDatabase(super.e);
  AppDatabase.defaults() : super(driftDatabase(name: 'heartbp'));

  @override
  int get schemaVersion => 1;
}

final databaseProvider = Provider<AppDatabase>((ref) {
  final db = AppDatabase.defaults();
  ref.onDispose(db.close);
  return db;
});
```

Schema changes: bump `schemaVersion`, run `dart run drift_dev make-migrations`, and implement the step in
`MigrationStrategy(onUpgrade: stepByStep(from1To2: (m, schema) async { … }))`. The generated migration
tests must pass.

## Local write plus outbox in one transaction

```dart
Future<Reading> record(NewReading input) {
  final reading = input.toReading(id: _uuid.v7(), clock: _clock);
  return _db.transaction(() async {
    await _db.into(_db.readings).insert(reading.toCompanion());
    await _db.into(_db.syncOutbox).insert(SyncOutboxCompanion.insert(
      entity: 'reading', entityId: reading.id,
      operation: SyncOperation.create, payload: jsonEncode(ReadingDto.from(reading).toJson()),
    ));
    return reading;
  });
}
```

`input` was validated when it was built (see heartbp-clinical-safety for entry validation). The
repository does not re-check it.

## Reading from Drift into the UI

```dart
final recentReadingsProvider = StreamProvider<List<Reading>>((ref) {
  return ref.watch(readingsRepositoryProvider).watchRecent(limit: 30);
});
```

`watch()` emits the current result immediately and again whenever a table it reads changes through
Drift.

## A screen controller

```dart
final readingEntryProvider =
    NotifierProvider<ReadingEntryController, ReadingEntryState>(ReadingEntryController.new);

class ReadingEntryController extends Notifier<ReadingEntryState> {
  @override
  ReadingEntryState build() => const ReadingEntryState.empty();

  void setSystolic(String raw) => state = state.copyWith(systolic: raw);

  Future<void> submit() async {
    final result = ReadingInput.parse(state.toRaw());
    switch (result) {
      case InvalidReadingInput(:final errors):
        state = state.copyWith(errors: errors);
      case ValidReadingInput(:final reading):
        state = state.copyWith(saving: true);
        final saved = await ref.read(readingsRepositoryProvider).record(reading);
        if (!ref.mounted) return;
        state = ReadingEntryState.saved(saved, ref.read(readingEvaluatorProvider).evaluate(saved));
    }
  }
}
```

## Sync engine

- Drains `SyncOutbox` ordered by `seq`. On success it deletes the row.

  | Response | Action |
  |---|---|
  | 2xx | delete the outbox row |
  | 409 with `code == already_exists` | delete the row, because the server already has this UUID |
  | 409 with any other code | mark failed, then pull and resolve with the conflict policy |
  | 401 | refresh the session once and retry; if that fails, stop and ask the user to sign in |
  | 429, 5xx, timeout, no network | stop the run and retry later with backoff |
  | other 4xx | mark the row failed and surface it in a settings screen |

  A failed row is never dropped silently.
- Pull runs after push. It upserts server-owned tables (targets, schedules) and advances the stored
  `updated_since` cursor. When medication schedules change, reminders are rescheduled.
- The sync engine is one class with one `Future<void> run()` guarded against concurrent runs. No
  isolates or background fetch until a measured need exists.

## API client

```dart
final httpClientProvider = Provider<http.Client>((ref) {
  final client = http.Client();
  ref.onDispose(client.close);
  return client;
});
```

`ApiClient` wraps that single client, adds auth and `Accept-Language`, decodes the error shape
`{"error": {"code", "message", "fields", "request_id"}}` into `ApiFailure`, and throws it. Callers
switch on `ApiFailure.code`. They never parse bodies themselves.

## Test harness

`Override` is exported from `package:flutter_riverpod/misc.dart` in Riverpod 3, not from the main
library.

```dart
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart';

Future<void> pumpApp(
  WidgetTester tester,
  Widget child, {
  List<Override> overrides = const [],
  Locale locale = const Locale('ar'),
  double textScale = 1.0,
}) {
  return tester.pumpWidget(ProviderScope(
    overrides: overrides,
    child: MaterialApp(
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      theme: buildTheme(),
      builder: (context, app) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: app!,
      ),
      home: child,
    ),
  ));
}
```

In-memory database for repository tests:

```dart
final db = AppDatabase(DatabaseConnection(NativeDatabase.memory(), closeStreamsSynchronously: true));
addTearDown(db.close);
```

Notifier tests:

```dart
final container = ProviderContainer.test(overrides: [
  readingsRepositoryProvider.overrideWith((ref) => ReadingsRepository(db, FakeApiClient())),
]);
```
