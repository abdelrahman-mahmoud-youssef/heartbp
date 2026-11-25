---
name: heartbp-mobile-architecture
description: Structure and rules for the HeartBP mobile app in mobile/ (Expo SDK 58, React Native, TypeScript strict) — feature-first folders, expo-router routes and guards, server data with TanStack Query, offline-first local storage with expo-sqlite and Drizzle plus a sync outbox, Arabic-first i18n and native RTL, EAS development builds, platform permissions (exact-alarm medication reminders, HealthKit/Health Connect, Bluetooth cuffs, emergency location and calling) and Jest testing. Use for any TypeScript/React Native work under mobile/ that is not purely visual styling, including builds, SDK upgrades and store releases. Supersedes expo-project-structure, expo-router, expo-data-fetching, expo-dev-client, expo-upgrade, eas-app-stores and react-native-best-practices where they conflict (rulings in heartbp-conventions). For a new screen load heartbp-ui-design too (it owns colors, type, spacing and screen design). Load heartbp-clinical-safety too when the work touches readings, targets, symptoms, alerts, notifications or the emergency flow.
---

# HeartBP mobile architecture

Read heartbp-conventions first. Platform permission details are in
[references/platform-rules.md](references/platform-rules.md). Code shapes for storage, sync, the API
client and tests are in [references/state-and-data.md](references/state-and-data.md). Every version and
license below was checked on 2026-11-25 against registry.npmjs.org and the package's docs or source.
Re-check before pinning, and never bump as a side effect of another task.

## Baseline

Expo SDK 58 (React Native 0.88, React 19.3, TypeScript ~6.0). The New Architecture is always on from
SDK 55 and cannot be disabled, so every native library must support it (TurboModule, Fabric or Nitro).
App ID `com.abdelrahmanmahmoud.heartbp` on both platforms. Android `minSdkVersion` 26 through
`expo-build-properties`. TypeScript `strict: true`, path alias `@/*` → `./src/*`.
`userInterfaceStyle: "light"` in the app config, with a dark status bar, because the first release has
one light token set (heartbp-ui-design).

| Package | Version line | License | Role |
|---|---|---|---|
| expo, expo-router | 58.x | MIT | runtime, file-based routing |
| react-native-screens, react-native-safe-area-context | 4.x, 5.x | MIT | expo-router's native stack and safe areas |
| expo-constants, expo-linking, expo-splash-screen, expo-status-bar | 58.x | MIT | expo-router peers, splash, status bar |
| expo-dev-client | 58.x | MIT | EAS development builds |
| expo-build-properties | 58.x | MIT | `minSdkVersion: 26` |
| expo-sqlite | 58.x | MIT | local database (source of truth), built with SQLCipher (`useSQLCipher: true`), and `expo-sqlite/kv-store` for small settings |
| expo-crypto | 58.x | MIT | random bytes for the database key and for UUIDv7 |
| uuid | 14.x | MIT | `v7()` for device-generated IDs, fed with expo-crypto bytes |
| drizzle-orm / drizzle-kit | 0.45.x / 0.31.x | Apache-2.0 / MIT | typed schema, queries, migrations |
| @tanstack/react-query | 5.x | MIT | online-only server reads (see below) |
| expo-network | 58.x | MIT | online state for TanStack Query's `onlineManager` and the sync engine |
| expo-localization | 58.x | MIT | device locale, RTL config plugin |
| i18next / react-i18next | 27.x / 18.x | MIT | translations, Arabic plural forms, typed keys |
| expo-font | 58.x | MIT | fonts embedded at build time |
| @expo/vector-icons | 15.x | MIT | the one icon family, always with a text label |
| expo-secure-store | 58.x | MIT | auth tokens and the database key only |
| expo-notifications | 58.x | MIT | medication reminders (local) and push |
| @kingstinct/react-native-healthkit | 16.x | MIT | HealthKit (iOS), needs `react-native-nitro-modules` (MIT) |
| react-native-health-connect | 4.x | MIT | Health Connect (Android) |
| react-native-ble-manager | 13.x | Apache-2.0 | Bluetooth cuffs |
| jest, jest-expo | 30.x, 58.x | MIT | test runner and Expo preset (dev) |
| @testing-library/react-native, test-renderer | 14.x, 1.x | MIT | component tests; `test-renderer` is RNTL 14's required peer (dev) |
| better-sqlite3, @types/better-sqlite3 | 13.x, 9.x | MIT | in-memory SQLite for repository tests under Node (dev) |
| babel-plugin-inline-import | 3.x | MIT | bundles Drizzle's `.sql` migrations (dev). Last published 2018; it is what Drizzle's Expo guide uses |
| eslint-config-expo, prettier, eslint-plugin-prettier, eslint-config-prettier | 58.x, 3.x, 5.x, 10.x | MIT | lint and format (dev) |

Install every Expo package with `npx expo install <pkg>` so the version matches the SDK. Add nothing
outside this table without proposing it to the user (heartbp-conventions, Dependencies).

**Drizzle track.** Drizzle's Expo guide currently installs the 1.0 release candidates
(`drizzle-orm@rc`, `drizzle-kit@rc`). This app pins the stable 0.45 / 0.31 lines. Both packages always
move together. Moving to 1.0 is a decision for when it ships stable.

## Scaffolding the app

`npx create-expo-app` with the SDK 58 default template and `--no-agents-md` (without it the template
writes AGENTS.md and `.claude/settings.json`). The default template also ships packages and settings
this project does not use or has not approved. Remove them in the scaffolding change, then run
`npx expo install --check`:

- `@expo/ui`, `expo-glass-effect`, `expo-symbols` (not approved; glass is a banned look)
- `expo-image`, `expo-device`, `expo-web-browser`, `react-native-gesture-handler` (unused until a
  feature needs them)
- `react-native-reanimated`, `react-native-worklets` (not approved; no animation library yet)
- `react-native-web`, `react-dom` and the `web` config block (no web target)
- `userInterfaceStyle: "automatic"` (set `"light"`; keep `expo-system-ui`, which applies it on
  Android)
- the demo screens, components, images and `scripts/reset-project.js`

`npx expo install` adds packages to `dependencies` even with `-- --save-dev` for Expo-versioned
packages; move test and lint tools to `devDependencies` afterwards.

Keep the template's `typedRoutes` and React Compiler settings.

## Development builds, not Expo Go

SQLite migrations with native config, notifications with exact alarms, HealthKit, Health Connect and
Bluetooth all need native code that Expo Go does not contain. The app runs only in an EAS development
build (`expo-dev-client`): `eas build --profile development --platform android|ios`, then
`npx expo start --dev-client`. Rebuild after adding a native library or changing app config. Never
write a fallback path "for Expo Go".

## Folder structure

```text
mobile/
├── app.config.ts                 typed app config, plugins, permissions, native string locales
├── eas.json                      development / preview / production profiles
├── drizzle.config.ts             dialect sqlite, driver expo
├── drizzle/                      generated migrations (drizzle-kit generate), committed
├── assets/fonts/                 bundled font files and their OFL license texts
├── test/                         render-app.tsx, create-test-db.ts (better-sqlite3 only here), fakes/
└── src/
    ├── app/                      expo-router routes only: each file renders a feature screen
    │   ├── _layout.tsx           providers, ErrorBoundary (with the call button), root Stack
    │   ├── emergency.tsx         always reachable (see Routing)
    │   ├── (onboarding)/         _layout.tsx runs the migration gate
    │   └── (main)/               _layout.tsx runs the migration gate; home lives here and it
    │                             becomes JavaScript Tabs once a second top-level screen exists
    ├── core/
    │   ├── db/                   database client factory, shared tables, migration gate
    │   ├── i18n/                 ar.json (template), en.json, init, direction, format.ts
    │   ├── network/              ApiClient, ApiFailure, SyncEngine
    │   ├── theme/                tokens, ThemeProvider, useTokens, contrast (see heartbp-ui-design)
    │   ├── ui/                   shared primitives: Screen, PrimaryButton, StatusMessage
    │   └── providers.tsx         services context, QueryClient, i18n, theme, session
    └── features/<feature>/
        ├── data/                 Drizzle tables, repository, API DTOs and decoders, platform adapters
        ├── domain/               types and rules, pure TypeScript (no React, no React Native)
        └── ui/                   screens, components, hooks
```

Features: `home`, `onboarding`, `medications`, `readings`, `history`, `sharing`, `emergency`,
`education`.
A feature imports another feature only through its `domain/` types or a hook it exports from
`ui/`. Nothing imports another feature's `data/`.

- Route files in `src/app/` hold no logic. `src/app/(main)/readings/index.tsx` is
  `export { ReadingsScreen as default } from '@/features/readings/ui/readings-screen'`.
- File names are kebab-case (`reading-entry-screen.tsx`). Components and types are PascalCase,
  functions and variables camelCase. Tests sit next to the file: `evaluate-reading.test.ts`.
- `StyleSheet.create` sits at the bottom of the component file and reads tokens (heartbp-ui-design).
- No module-level singletons for the database, API client or adapters. `core/providers.tsx` creates
  them once and passes them through one services context.

## State and data

| Need | Tool |
|---|---|
| Data the patient creates or the app must show offline (readings, doses, schedules, targets, symptoms, contacts) | Drizzle on expo-sqlite; repositories expose queries, hooks wrap them in `useLiveQuery` |
| Online-only server reads (education articles, doctor search, sharing status) | TanStack Query hooks, one `queryKeys` factory |
| App-wide state (session, locale, onboarding done) | one React context each, in `core/providers.tsx` |
| Screen state | `useState` / `useReducer` in the screen |
| Small settings (locale choice, reminder notice dismissed) | `expo-sqlite/kv-store` |
| Auth tokens, database key | `expo-secure-store`, nothing else |

- Screens never call `fetch`, never touch the database client and never format clinical values
  themselves. They call a feature hook (`useRecordReading()`), which calls the repository. Query
  objects are built in the repository, not in `ui/`.
- Domain rules (reading evaluation, dose windows) are pure functions in `domain/`, tested without
  React.
- No zustand, Redux or MobX. Context plus the database covers the app. A store library needs a named
  problem and the user's approval.
- TanStack Query is never used for patient-created data. Its cache is not the source of truth and is
  not persisted. Wire `focusManager` to `AppState` and `onlineManager` to expo-network's
  `addNetworkStateListener`.
- SecureStore holds the access and refresh tokens and the database key, nothing else. User and profile objects go in
  SQLite: some iOS releases reject SecureStore values above about 2 KB.

## Offline-first

SQLite is the source of truth for every screen. The UI reads the database and never waits on the
network to show data. The database is encrypted with SQLCipher from the first launch, with a key kept
in expo-secure-store (setup in the state-and-data reference).

1. **Write locally first.** A user action writes the row and a `sync_outbox` row in one Drizzle
   transaction. `useLiveQuery` re-renders the screen from the database.
2. **Sync queue.** `SyncEngine` in `core/network` drains `sync_outbox` in order on app start, on
   return to foreground, after each local write and after a failure with exponential backoff. Each entry
   is sent with its device-generated UUIDv7 as the idempotency key, so a retry never duplicates a
   record. Only one run at a time.
3. **Conflict policy:**
   - Readings, symptom logs and dose confirmations are append-only facts created on the device. They
     never conflict. The server keeps the first copy of each UUID and answers 409 `already_exists` to
     a repeat, which sync treats as success.
   - Medication schedules: the server copy wins (newer server `updated_at`). The app pulls it and
     reschedules reminders.
   - Doctor targets and doctor-authored data are server-owned and read-only on the device.
4. Pull uses a per-table `updated_since` cursor stored in SQLite.

Why not Qistak's approach (the TanStack Query cache persisted and encrypted on the device): that suits
screens that mirror the server. Here the device creates the records, must keep them while offline for
days, and must evaluate them for the emergency flow, so they need real tables, queries and migrations.

Code shapes are in the state-and-data reference.

## Routing

- expo-router with `typedRoutes` (on in the SDK 58 template). Navigate with typed `Link` and
  `router.push`, never with string-built paths.
- Auth and onboarding guards use `<Stack.Protected guard={…}>`.
- **The emergency route is never blocked** (heartbp-clinical-safety §4):
  - `/emergency` is a `Stack.Screen` in the root layout, **outside every `Stack.Protected` block**.
    Expo Router includes every route unless a Protected block excludes it.
  - The root layout renders its Stack immediately. It does not wait for migrations, fonts, the session
    or sync. The migration gate (`useMigrations`) runs in the `(onboarding)` and `(main)` layouts.
  - The emergency screen reads emergency contacts best-effort. If the database is not ready or fails,
    it still shows the call button, and "Alert my contacts" opens an empty SMS composer.
  - The root `ErrorBoundary` and the migration-failure screen show a localized message, a retry button
    and the emergency call button. They never show `error.message`.
- Tabs use expo-router's JavaScript `Tabs`, and headers use a custom `header` component built from
  tokens. Not `NativeTabs` and not the default iOS 26 header: both render Liquid Glass, a banned look.
- When reduce motion is on, the root Stack sets `animation: 'none'`. Native transitions do not read the
  motion tokens otherwise.
- No web target and no deep links until a feature needs one.

## Localization and RTL (Arabic first)

- **Library:** i18next with react-i18next. `src/core/i18n/ar.json` is the template. A type declaration
  (`CustomTypeOptions` with `resources` typed from `ar.json`) makes `t('readings.saveButton')` a compile
  error when the key does not exist.
- **Key parity:** `en.json` has every key of `ar.json` once plural suffixes are removed. Arabic needs
  `_zero`, `_one`, `_two`, `_few`, `_many` and `_other`; English needs `_one` and `_other`. A unit test
  compares the two files with suffixes stripped.
- **Plural support:** i18next uses `Intl.PluralRules`. Hermes's Intl documentation does not list it,
  and i18next silently falls back to a rule that never selects `_few` or `_many`. Check
  `typeof Intl.PluralRules` and the Arabic forms on the first development build. A PluralRules polyfill
  is decided then, if Hermes lacks it (heartbp-conventions).
- **Language:** the device language if it is Arabic or English (from `expo-localization`
  `getLocales()`), otherwise Arabic. A choice made in settings is stored in kv-store and wins.
- **Direction uses React Native's native RTL**, configured by the expo-localization plugin:
  `["expo-localization", { "supportsRTL": true, "supportedLocales": ["ar", "en"] }]`. React Native
  computes `isRTL` as forced, or allowed and the device language is RTL. So at startup:
  `I18nManager.allowRTL(isArabic); I18nManager.forceRTL(isArabic);`. If `I18nManager.isRTL` still
  differs from `isArabic`, call `reloadAppAsync()` from `expo`, at most once per language choice
  (a kv-store flag records it, so a mismatch can never loop). A device already in Arabic or English
  needs no reload; a reload happens when the chosen language differs from the device's. Do not set
  `forcesRTL: true`: it would render English RTL too.
- Why not Qistak's JS-only direction (native mirroring off, `direction` set per surface): Qistak chose
  it because Expo Go ignores `forceRTL`. HeartBP never runs in Expo Go, and native RTL mirrors native
  headers, back gestures, text inputs and system controls without each surface handling direction.
- Every user-visible string, including accessibility labels, notification text and channel names,
  comes from the translation files. No string literals in components. iOS permission strings are
  localized through the app config `locales` field.
- Layout uses logical properties: `marginStart`/`marginEnd`, `paddingStart`/`paddingEnd`,
  `start`/`end`, `borderStartWidth`. `left`/`right` styles swap under RTL, which is never relied on.
- Pointing icons (back, next, send) mirror with `transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }]`.
- Numbers, dates and times go through `core/i18n/format.ts`, built on `Intl`. Whether Arabic shows
  Western (0-9) or Arabic-Indic (٠-٩) digits is an open decision, set in that one file. Hermes ignores
  `numberingSystem` in `Intl.DateTimeFormat` on iOS, so `format.ts` maps digits itself where needed. A
  unit test asserts the chosen digits for numbers, dates and times in Arabic.
- LTR fragments inside Arabic text (phone numbers, codes, `120/80`) are wrapped in Unicode isolates
  (U+2066 … U+2069) by one helper, `isolateLtr()`. Blood pressure values and charts render in an LTR
  `View` (`style={{ direction: 'ltr' }}`).

## Platform rules (summary)

- **Medication reminders:** expo-notifications local schedules. Declare `SCHEDULE_EXACT_ALARM`, never
  `USE_EXACT_ALARM`. Use `delivery: 'alarmClock'` when the exact-alarm permission is granted, and
  `bestEffort` with a visible notice when it is not. Reschedule everything from SQLite on start, on
  return to foreground and after a timezone change. On iOS schedule only the next 64.
- **Health data:** one `HealthStore` adapter over @kingstinct/react-native-healthkit (iOS) and
  react-native-health-connect (Android). Imported readings pass the same entry validation as manual ones.
- **Bluetooth:** one `BloodPressureCuff` adapter over react-native-ble-manager. Blood Pressure Service
  `0x1810`, measurement `0x2A35` by indication.
- **Location and calling:** location only during an active emergency. The dialer opens with React
  Native's built-in `Linking.openURL('tel:…')`, which needs no package.

Every permission is requested when its feature needs it, after an explanation screen, and a refusal
leaves the rest of the app working. Full details, config and evidence are in the platform reference.

## Testing

| Layer | Test | Rules |
|---|---|---|
| domain rules | Jest unit tests next to the file | Table-driven over the shared evaluation cases. No React imports. |
| repositories and sync | Jest with `drizzle-orm/better-sqlite3` on `':memory:'` | The same schema and migrations as the app. No database mocks. The API side uses a hand-written fake `ApiClient`. |
| data-changing migrations | Jest with better-sqlite3 | Apply the migrations before the new one, insert rows, apply the new one, check the rows. |
| hooks and screens | React Native Testing Library through `test/render-app.tsx` | Providers, a fresh QueryClient, i18n in Arabic, the in-memory database. Also rendered in English. |
| flows | manual on a development build until the end-to-end tool is chosen at release | Medication reminder, reading entry (manual and fake cuff), emergency flow. |

- The jest-expo preset stubs the native SQLite module, which is why repository tests use better-sqlite3.
  Repositories take the Drizzle database as a constructor argument typed for the synchronous SQLite
  dialect, so both drivers fit.
- `useLiveQuery` does not re-run under Jest: its change listener is a stub and better-sqlite3 emits no
  change events. A screen test that saves and then expects new data re-renders the screen explicitly or
  asserts on the repository.
- Jest has no layout engine, so the 200% font-scale check is manual on a development build
  (heartbp-ui-design checklist).
- Find elements by role and accessible name, or by `testID` where text is localized and would change
  with translations. No snapshot tests.
- `@testing-library/jest-native` is deprecated. Its matchers are built into React Native Testing Library.
- React Native Testing Library 14's `render` is async: always `await` it (or `await renderApp(...)`).
- TypeScript 6 no longer loads `@types/*` automatically, so `tsconfig.json` lists `"types": ["jest"]`.
- No mocking libraries. Fakes are small classes or objects in `test/fakes/`.

## Commands (from mobile/)

```text
npx expo start --dev-client          run against an installed development build
npx tsc --noEmit                     type check
npx expo lint                        ESLint (eslint-config-expo flat config + prettier)
npx prettier --check .               format check (--write to format)
npx jest                             unit and component tests
npx drizzle-kit generate             write a migration after a schema change
eas build --profile development -p android   development build (only when asked)
```
