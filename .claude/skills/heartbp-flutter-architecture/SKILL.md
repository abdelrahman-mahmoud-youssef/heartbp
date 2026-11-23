---
name: heartbp-flutter-architecture
description: Structure and rules for the HeartBP Flutter app in mobile/ — feature-first folders, Riverpod state, offline-first Drift storage and sync, go_router, Arabic-first localization and RTL, platform permissions (exact alarms, Health Connect/HealthKit, Bluetooth cuffs, emergency location) and Flutter testing. Use for any Dart/Flutter work under mobile/ that is not purely visual styling. Supersedes flutter-apply-architecture-best-practices, flutter-setup-declarative-routing, flutter-setup-localization, flutter-use-http-package and dart-add-unit-test where they conflict. For a new screen, load heartbp-ui-design too (it owns colors, type, spacing and screen design). Load heartbp-clinical-safety too when the work touches readings, targets, symptoms, alerts, notifications or the emergency flow.
---

# HeartBP Flutter architecture

Read heartbp-conventions first. Platform permission details are in
[references/platform-rules.md](references/platform-rules.md). Code shapes for state, storage and sync
are in [references/state-and-data.md](references/state-and-data.md).

## Baseline

Flutter 3.50.x stable with Dart 3.14, so `environment: sdk: ^3.14.0`. That allows primary constructors.
Use them in new code where they shorten a class. Do not mass-migrate existing classes.

| Package | Version line | Role |
|---|---|---|
| flutter_riverpod | 3.x | state and dependency injection |
| drift, drift_flutter, drift_dev | 2.35.x / 0.3.x | local database, source of truth |
| go_router | 18.x | routing |
| flutter_localizations + intl, gen-l10n | SDK | Arabic and English |
| http | 1.x | API client |
| flutter_local_notifications | 23.x | medication reminders |
| timezone, flutter_timezone | current stable lines | `TZDateTime` and the device zone for reminders |
| firebase_messaging | 17.x | server push |
| health | 14.x | HealthKit and Health Connect |
| universal_ble | 3.x | Bluetooth cuffs, only through the `BloodPressureCuff` adapter (see the platform reference) |

No Riverpod code generation. Providers are declared explicitly. Do not use Riverpod's experimental
mutations or offline persistence. Drift is the persistence layer.

## Folder structure

```text
mobile/lib/
├── main.dart                     bootstrap: bindings, Firebase, ProviderScope, App
├── app.dart                      MaterialApp.router, theme, locales
├── core/
│   ├── database/                 AppDatabase, tables shared by features, migrations
│   ├── di/                       providers for AppDatabase, http.Client, clock, platform adapters
│   ├── l10n/                     *.arb files and the generated AppLocalizations
│   ├── network/                  ApiClient, ApiFailure, sync engine
│   ├── routing/                  router provider, route names
│   └── theme/                    tokens and ThemeData (see heartbp-ui-design)
└── features/<feature>/
    ├── data/                     Drift tables and DAOs, API DTOs, repository, platform adapters
    ├── domain/                   immutable entities, rules, pure Dart only (no Flutter imports)
    └── presentation/             screens, widgets, Notifier controllers
```

Features: `onboarding`, `medications`, `readings`, `history`, `sharing`, `emergency`, `education`.
A feature imports another feature only through its `domain/` types or a provider it exposes. Nothing
imports another feature's `data/` or `presentation/`.

## Riverpod rules

| Need | Provider |
|---|---|
| A dependency (database, client, adapter, repository) | `Provider` |
| Reactive data from Drift | `StreamProvider` over a DAO `watch()` |
| One-off async load | `FutureProvider` |
| Screen state with user actions | `NotifierProvider` / `AsyncNotifierProvider` |

- Widgets render state and forward user intent: `ref.watch` in `build`, `ref.read(x.notifier).method()`
  in callbacks. No business logic, validation, formatting of clinical values or I/O in widgets.
- Notifiers call repositories. Repositories own Drift and the API client. Notifiers never touch
  `AppDatabase` or `http.Client` directly.
- Domain rules (reading evaluation, dose windows) are plain Dart in `domain/` with no Riverpod imports.
- Check `ref.mounted` after an `await` before setting state.
- Families take a value-type argument (an ID), never a mutable object.

Bad:

```dart
onPressed: () async {
  final db = ref.read(databaseProvider);
  if (int.parse(sys.text) > 140) showDialog(...);
  await db.into(db.readings).insert(...);
}
```

Good:

```dart
onPressed: () => ref.read(readingEntryProvider.notifier).submit(),
```

## Offline-first

Drift is the source of truth for every screen. The UI watches Drift and never waits on the network to
show data.

1. **Write locally first.** A user action writes the row and a `sync_outbox` row in one Drift
   transaction. The UI updates from the Drift stream immediately.
2. **Sync queue.** The `SyncEngine` in `core/network` drains `sync_outbox` in order on app start,
   resume, after each local write, and after a failure with exponential backoff. Each entry is sent
   with its client-generated UUIDv7 as the idempotency key, so a retry never duplicates a record.
3. **Conflict policy:**
   - Readings, symptom logs and dose confirmations are append-only facts created on the device. They
     never conflict. The server stores the first copy of each UUID.
   - Medication schedules: the server's copy wins on conflict (newer `updated_at` on the server). The
     app re-pulls and reschedules reminders.
   - Doctor targets and doctor-authored data are server-owned and read-only on the device.
4. Pull uses a per-table `updated_since` cursor stored in Drift.

Code shapes for tables, the outbox transaction and the sync loop are in the state-and-data reference.

## Routing

- The `GoRouter` is created inside `routerProvider` so `redirect` can read onboarding and session
  state. A `Listenable` bridged from those providers is passed as `refreshListenable`.
- Paths and names are constants in `core/routing/routes.dart`. Navigate by name with `context.goNamed`.
  No raw path strings in widgets.
- Bottom navigation is a `StatefulShellRoute.indexedStack`.
- `/emergency` is a top-level route outside the shell, reachable from every screen. `redirect` returns
  `null` for it unconditionally (the never-blocked rule is owned by heartbp-clinical-safety §4).
- No `usePathUrlStrategy`, no web deep links. go_router_builder is not used.

## Localization (Arabic first)

`mobile/l10n.yaml`:

```yaml
arb-dir: lib/core/l10n
template-arb-file: app_ar.arb
output-localization-file: app_localizations.dart
nullable-getter: false
untranslated-messages-file: build/untranslated_messages.json
```

- `flutter: generate: true` in pubspec. Do not set `synthetic-package`: it was removed and `true` is
  now a hard error. Import with `import 'package:<app>/core/l10n/app_localizations.dart';`.
- `supportedLocales: [Locale('ar'), Locale('en')]`. Arabic is first and is the fallback.
- Every user-visible string is an ARB key with an `@key.description` written in English for
  translators. Every key exists in both `app_ar.arb` and `app_en.arb` in the same change.
  `untranslated_messages.json` must be empty.
- No string literals in widgets, including button labels, semantics labels, snackbars and error text.
  API error `code` values map to ARB keys in one place.
- Numbers, dates and times are formatted only through the formatters in `core/l10n/formatters.dart`,
  built on `intl`. Whether Arabic shows Western (0-9) or Arabic-Indic (٠-٩) digits is an open product
  decision and is set in that one file. Widget tests assert the chosen digits in Arabic.

RTL-safe layout:

| Use | Not |
|---|---|
| `EdgeInsetsDirectional.only(start: …)` | `EdgeInsets.only(left: …)` |
| `AlignmentDirectional.centerStart` | `Alignment.centerLeft` |
| `PositionedDirectional(start: …)` | `Positioned(left: …)` |
| `TextAlign.start` | `TextAlign.left` |
| `BorderRadiusDirectional` | `BorderRadius.only(topLeft: …)` |

Icons that point (back, next, send) come from the directional set or are mirrored with
`matchTextDirection: true`. Charts and BP values stay left-to-right where the convention is
numeric (`120/80`). Wrap them in `Directionality(textDirection: TextDirection.ltr)`.

## Platform rules (summary)

- Exact alarms: denied by default on Android 14+. Onboarding asks for "Alarms & reminders". When
  denied, reminders fall back to inexact scheduling with a visible notice. Never declare
  `USE_EXACT_ALARM`.
- Health Connect needs minSdk 26 and `FlutterFragmentActivity`. HealthKit hides read-permission status,
  so treat "no data" as a normal state.
- Bluetooth: `BLUETOOTH_SCAN` (neverForLocation) and `BLUETOOTH_CONNECT` on Android 12+, location only up
  to SDK 30, `NSBluetoothAlwaysUsageDescription` on iOS. Read the standard Blood Pressure Service
  (`0x1810` / `0x2A35`, indicate) with universal_ble behind the `BloodPressureCuff` adapter.
- Location: foreground only, plus a location foreground service while an emergency is active. No
  `ACCESS_BACKGROUND_LOCATION`.

Every permission is requested at the moment its feature needs it, after an explanation screen, and
every refusal leaves the rest of the app working. Full details and manifest entries are in the
platform reference.

## Testing

| Layer | Test | Rules |
|---|---|---|
| domain rules | unit (`test/features/<f>/domain/`) | Table-driven over the shared evaluation cases. No Flutter imports. |
| repositories | unit with Drift `NativeDatabase.memory()` | Real SQL, no mocks. The API side uses a hand-written fake `ApiClient`. |
| notifiers | `ProviderContainer.test(overrides: […])` | Override repositories with fakes or in-memory versions. |
| screens | widget tests via `test/helpers/pump_app.dart` | `ProviderScope` overrides, localization delegates, `Locale('ar')`. Also run at `TextScaler.linear(2.0)` and in English. |
| flows | `integration_test/` with `flutter test integration_test` | Medication reminder, reading entry (manual and cuff fake), emergency flow. |

- No mockito, no build_runner mocks. Fakes are small classes in `test/fakes/`.
- Drift migrations are tested with the tests generated by `dart run drift_dev make-migrations`.
- Find widgets by `Key`. Text and semantics labels are localized and change with translations.

## Commands (from mobile/)

```text
dart format .                       format
flutter analyze                     lint (flutter_lints/flutter.yaml + strict modes)
flutter test                        unit and widget tests
flutter test integration_test       integration tests on a device or emulator
dart run build_runner build -d      regenerate Drift code
dart run drift_dev make-migrations  after every schema change
flutter gen-l10n                    regenerate localizations
```
