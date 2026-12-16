---
name: heartbp-mobile-architecture
description: Structure and rules for the HeartBP mobile app in mobile/ (Expo SDK 58, React Native, TypeScript strict) — feature-first folders, expo-router routes and guards, server data with TanStack Query, an encrypted local copy (expo-sqlite, Drizzle) synced with the server through an outbox, Arabic-first i18n and native RTL, EAS development builds, the device account (no sign-in), platform permissions (exact-alarm medication reminders, emergency location, SMS and calling) and Jest testing. Use for any TypeScript/React Native work under mobile/ that is not purely visual styling, including builds, SDK upgrades and store releases. Supersedes expo-project-structure, expo-router, expo-data-fetching, expo-dev-client, expo-upgrade, eas-app-stores and react-native-best-practices where they conflict (rulings in heartbp-conventions). For a new screen load heartbp-ui-design too (it owns colors, type, spacing and screen design). Load heartbp-clinical-safety too when the work touches readings, targets, symptoms, alerts, notifications or the emergency flow.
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
App ID `com.abdelrahmanmahmoud.heartbp` on both platforms. Android `minSdkVersion` is React Native's
default (24); no dependency needs more. TypeScript `strict: true`, path alias `@/*` → `./src/*`.
`userInterfaceStyle: "light"` in the app config, with a dark status bar, because the first release has
one light token set (heartbp-ui-design).

| Package | Version line | License | Role |
|---|---|---|---|
| expo, expo-router | 58.x | MIT | runtime, file-based routing |
| react-native-screens, react-native-safe-area-context | 4.x, 5.x | MIT | expo-router's native stack and safe areas |
| expo-constants, expo-linking, expo-splash-screen, expo-status-bar | 58.x | MIT | expo-router peers, splash, status bar |
| expo-dev-client | 58.x | MIT | EAS development builds |
| expo-sqlite | 58.x | MIT | encrypted local copy of the patient's server data, built with SQLCipher (`useSQLCipher: true`), and `expo-sqlite/kv-store` for small settings |
| expo-crypto | 58.x | MIT | random bytes for the database key, the device secret and UUIDv7 |
| uuid | 14.x | MIT | `v7()` for device-generated IDs, fed with expo-crypto bytes |
| drizzle-orm / drizzle-kit | 0.45.x / 0.31.x | Apache-2.0 / MIT | typed schema, queries, migrations |
| @tanstack/react-query | 5.x | MIT | online-only server reads (see below) |
| expo-network | 58.x | MIT | online state for TanStack Query's `onlineManager` and the sync engine |
| expo-localization | 58.x | MIT | device locale, RTL config plugin |
| i18next / react-i18next | 27.x / 18.x | MIT | translations, Arabic plural forms, typed keys |
| expo-font | 58.x | MIT | fonts embedded at build time |
| @expo/vector-icons | 15.x | MIT | the one icon family (MaterialCommunityIcons, decided 2026-12-15), always with a text label |
| @react-native-community/datetimepicker | 9.2.x (SDK 58 bundled) | MIT | native time and date pickers; its config plugin applies the token colors to the Android dialogs |
| expo-secure-store | 58.x | MIT | the device account (secret, patient ID, tokens) and the database key only |
| expo-notifications | 58.x | MIT | medication reminders (local) and push |
| expo-background-task, expo-task-manager | 58.x | MIT | best-effort background refresh of the reminder schedule (platform reference, rule 9) |
| expo-location | 58.x | MIT | one foreground fix for the emergency message and for sorting hospitals by distance (platform reference, Emergency location) |
| expo-sms | 58.x | MIT | the SMS composer for "Alert my contacts", several recipients on both platforms |
| expo-contacts | 58.x | MIT | picking an emergency contact from the address book (`Contact.presentPicker`) |
| libphonenumber-js | 1.13.x | MIT | emergency contact numbers to E.164 on the device, offline |
| expo-print, expo-sharing | 58.x | MIT | the doctor report: HTML to PDF in the system web view, then the share sheet |
| expo-file-system, expo-asset | 58.x | MIT | reading the bundled Arabic font into the report and deleting the PDF (both already came with `expo`) |
| @maplibre/maplibre-react-native | 11.5.2 (exact; Expo does not pin it) | MIT | the hospitals map, OpenFreeMap vector tiles, no API key on either platform |
| jest, jest-expo | 30.x, 58.x | MIT | test runner and Expo preset (dev) |
| @testing-library/react-native, test-renderer | 14.x, 1.x | MIT | component tests; `test-renderer` is RNTL 14's required peer (dev) |
| better-sqlite3, @types/better-sqlite3 | 13.x, 9.x | MIT | in-memory SQLite for repository tests under Node (dev) |
| babel-plugin-inline-import | 3.x | MIT | bundles Drizzle's `.sql` migrations (dev). Last published 2018; it is what Drizzle's Expo guide uses |
| eslint-config-expo, prettier, eslint-plugin-prettier, eslint-config-prettier | 58.x, 3.x, 5.x, 10.x | MIT | lint and format (dev) |
| react-dom, react-native-web, @expo/metro-runtime | SDK 58 versions | MIT | the web version (see Web) |
| maplibre-gl | 6.20.0 (exact) | BSD-3-Clause | the hospitals map on web; draws Arabic without a plugin |
| @expo-google-fonts/readex-pro | 0.4.1 (exact) | MIT, fonts OFL-1.1 | the app font, Arabic and Latin (heartbp-ui-design) |
| @axe-core/playwright | 4.14.1 (exact) | MPL-2.0 | the web accessibility check, `e2e/web-a11y.e2e.ts` (dev) |
| react-native-reanimated, react-native-worklets | 4.7.1, 0.13.0 (exact) | MIT | the breathing circle (approved 2026-12-10); Jest uses `test/jest-resolver.js`, which chains Reanimated's resolver with React Native's |
| expo-haptics | 58.0.8 (exact) | MIT | a light tap at each breathing phase change (not on web) |
| @formatjs/intl-pluralrules | 7.2.1 (exact) | MIT | Arabic plural forms where Hermes lacks `Intl.PluralRules` |
| @formatjs/intl-locale | 5.5.3 (exact) | MIT | required by the PluralRules polyfill |
| @formatjs/intl-getcanonicallocales | 4.0.0 (exact) | MIT | required by the Locale polyfill |
| expo-application | 58.1.2 (exact) | MIT | version and build number on the About screen |
| expo-updates | 58.0.23 (exact) | MIT | EAS Update; `runtimeVersion` policy `fingerprint`, channels preview, testflight and production |
| serve | 14.2.8 (exact) | MIT | serves the web export with its headers (dev dependency, used by the web service) |
| @playwright/test, @types/react-dom | 1.65.2, 19.3.0 (exact) | Apache-2.0, MIT | the web smoke test and the web picker test (dev) |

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
- `userInterfaceStyle: "automatic"` (set `"light"`; keep `expo-system-ui`, which applies it on
  Android)
- the demo screens, components, images and `scripts/reset-project.js`

`npx expo install` adds packages to `dependencies` even with `-- --save-dev` for Expo-versioned
packages; move test and lint tools to `devDependencies` afterwards.

Keep the template's `typedRoutes` and React Compiler settings.

## Development builds, not Expo Go

SQLCipher, notifications with exact alarms and background tasks all need native code that Expo Go
does not contain. The app runs only in an EAS development
build (`expo-dev-client`): `eas build --profile development --platform android|ios`, then
`npx expo start --dev-client`. Rebuild after adding a native library or changing app config. Never
write a fallback path "for Expo Go".

## Folder structure

```text
mobile/
├── index.ts                      entry: defines background tasks, then loads expo-router/entry
├── app.config.ts                 typed app config, plugins, permissions, native string locales
├── eas.json                      development / preview / testflight (store build, preview env) / production
├── drizzle.config.ts             dialect sqlite, driver expo
├── drizzle/                      generated migrations (drizzle-kit generate), committed
├── assets/fonts/                 bundled font files and their OFL license texts
├── test/                         render-app.tsx, create-test-db.ts (better-sqlite3 only here), fakes/
└── src/
    ├── app/                      expo-router routes only: each file renders a feature screen
    │   ├── _layout.tsx           providers, ErrorBoundary (with the call button), root Stack
    │   ├── emergency.tsx         always reachable (see Routing)
    │   ├── nearest-hospitals.tsx, hospital/[id].tsx   outside (main) too, so the emergency screen reaches them
    │   └── (main)/               _layout.tsx runs the migration gate and the one data provider;
    │                             onboarding.tsx until setup is done, then (tabs)/ (JavaScript Tabs)
    ├── core/
    │   ├── db/                   database client factory, shared tables, migration gate
    │   ├── i18n/                 ar.json (template), en.json, init, direction, format.ts
    │   ├── network/              ApiClient, ApiFailure, SessionManager, SyncEngine
    │   ├── theme/                tokens, ThemeProvider, useTokens, contrast (see heartbp-ui-design)
    │   ├── ui/                   shared primitives: Screen, PrimaryButton, StatusMessage
    │   └── providers.tsx         services context, QueryClient, i18n, theme, session
    └── features/<feature>/
        ├── data/                 Drizzle tables, repository, API DTOs and decoders, platform adapters
        ├── domain/               types and rules, pure TypeScript (no React, no React Native)
        └── ui/                   screens, components, hooks
```

Features: `onboarding`, `medications` (also Today), `readings`, `history`, `emergency`, `hospitals`,
`account` (the More tab).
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
| Patient data, read from the local copy of the server's data (readings, doses, schedules, targets, symptoms, contacts) | Drizzle on expo-sqlite; repositories expose queries, hooks wrap them in `useLiveQuery` |
| Online-only server reads (none yet) | TanStack Query hooks, one `queryKeys` factory |
| App-wide state (locale, onboarding done, device reset) | one React context each, in `core/providers.tsx` |
| Screen state | `useState` / `useReducer` in the screen |
| Small settings (locale choice, reminder notice dismissed) | `expo-sqlite/kv-store` |
| Device account (secret, patient ID, tokens), database key | `expo-secure-store`, nothing else |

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
- SecureStore holds the device account and the database key, nothing else. User and profile objects
  go in SQLite: some iOS releases reject SecureStore values above about 2 KB.

## Data, sync and offline

**The server is the source of truth** (heartbp-conventions, Data architecture). The Go API and Postgres
hold all patient data, tied to the patient's account. The phone keeps an encrypted local copy (SQLCipher,
key in expo-secure-store; setup in the state-and-data reference) for offline reads and for reminders,
plus an outbox of local changes. Screens read the local copy and never wait on the network to show
data.

1. **Write locally first.** A user action writes the row and an outbox row in one Drizzle transaction.
   `useLiveQuery` re-renders the screen from the local copy.
2. **Push, then pull.** `SyncEngine` in `core/network` pushes the outbox, then pulls, on app open, on
   return to the foreground, after a local change once online, and on reconnect. A pull also follows
   every push. Only one run at a time; failures retry with exponential backoff.
3. **Sync rules** (the same on both sides; the server enforces them):
   - IDs are client-generated UUIDv7, so a repeated push of the same row is idempotent.
   - Every row carries the server's `version`. A push sends each changed row with the version it was
     based on (0 for a new row). If the server row has moved on, that is a conflict: the server copy
     wins and comes back in the response, and the app replaces its local row with it.
   - The one exception is dose status: `taken` or `skipped` always beats `pending` or `missed`, in
     either direction.
   - Deletes are soft (`deleted_at`), so deletions travel as tombstones.
   - The server assigns a monotonic change cursor to every change. A pull asks for all changes since
     the stored cursor, page by page, and stores the new cursor only after the page is applied.
   - Server copies replace local rows. A pulled row never creates an outbox entry.
4. **Dose events.** Pending dose rows for future times are a projection of the schedules, rebuilt on the
   device by the reminder scheduler. A dose event is pushed only once it is a fact: taken, skipped or
   missed. Its server identity is the pair (medication, scheduled local time), so two devices that
   projected the same dose under different IDs converge on the server's row.
5. **Reminders are always scheduled from the local copy**, never fetched at reminder time, and the
   rolling window is refilled after every pull.
6. **Delete my data** deletes the local database file, its SecureStore key and the outbox, so nothing
   of the patient stays on the device (see Device account).

Why a local copy at all, and not just a cache (Qistak persists its TanStack Query cache): the patient
must see and act on doses and reminders while offline for days, and the emergency flow cannot wait for
the network, so the copy needs real tables, queries and migrations.

Code shapes are in the state-and-data reference.

## Device account (decided 2026-12-02)

There is no sign-in, no sign-out and no `(auth)` route group (heartbp-conventions, Device account).

- `SessionManager` (`core/network/session.ts`) keeps `{secret, patientId, tokens}` in one SecureStore
  item, `heartbp.deviceAccount` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`). On first open it creates the
  secret with expo-crypto `getRandomBytes(32)` (base64url) and stores it before any request.
- The app works offline from the first open: local data and the outbox work at once, and the device
  registers on the first sync push once the network is there.
- The first request that needs the server calls `POST /v1/auth/device/register`. Register, session and
  refresh share one pending promise, so concurrent requests make one call. A lost register response is
  answered by registering again with the same secret, which the server treats as the same patient.
- A 401 or 403 from `POST /v1/auth/refresh` clears the tokens and calls `POST /v1/auth/device/session`.
  If that also fails (`device_unknown`), local data is kept and sync stays in its error state and
  retries. Nothing is wiped.
- A generation counter makes a response that arrives after a reset unable to bring the account back.
  Store writes run in order.
- "Delete my data" (Account): calls `DELETE /v1/me` only if the device has registered (otherwise it is
  local only and works offline), then `resetDevice` forgets the account, unregisters the background
  task, cancels notifications, deletes report files, the database and its key (the outbox goes with
  it) and the onboarding flag. The next use starts a new account.
- Linked devices (Settings, decided 2026-12-03):
  - "Link a computer or another phone" (`/link-device`) issues a code and shows it as two groups of
    four, counting down from when the response arrived, since the phone's clock may be wrong.
  - "Linked devices" (`/devices`) lists the account's devices through TanStack Query and removes
    another one after a confirmation.
  - "Use my existing account" (`/join-account`) takes a code from another device. When this phone holds
    data (`core/db/patient-data.ts`) it warns that the data is deleted and cannot be reached again.
    `core/join-account.ts` links, ends requests in flight (`SessionManager.suspend`), clears
    notifications and reports, deletes the database, and only then stores the linked account and
    reopens, so the old outbox can never reach the joined account; the new copy is pulled.
- Installs from the phone sign-in era (SecureStore key `heartbp.session`) have their local database and
  onboarding flag wiped once on open, then that key is deleted (`core/retire-phone-sign-in.ts`).

## Web (decided 2026-12-03)

The browser version is the same codebase through Expo's web support, not a second app. It is online
only and never stores patient data at rest.
- **Splits:** a module that imports a phone-only package has a `.web.ts(x)` twin, so the package never
  reaches the web bundle (`node scripts/check-web-bundle.mjs <export dir>` reads the source maps and fails
  on any). Twins: `core/db/open-database`, `core/network/account-store`, `core/settings`,
  `core/i18n/direction`, `core/background/reminder-refresh-task`, `core/retire-phone-sign-in`,
  `core/theme/web-styles` (the focus ring), `core/ui/picker-field`, `core/ui/emergency-bar` (the round
  emergency button), `history/ui/lazy-readings-chart` and `hospitals/ui/lazy-hospital-map` (the web
  loads the chart and MapLibre as separate chunks), and in features the reminder notifications, the
  reminder-tap hook, reminder notices, the address book, the emergency screen, the report file and the hospital
  map. Small differences inside a shared screen use `Platform.OS === 'web'`.
- **Data:** an in-memory expo-sqlite database (`openDatabaseAsync(':memory:')`, because the web worker
  loads SQLite asynchronously), filled by a full pull when the page loads; the repositories, outbox and
  SyncEngine run unchanged and writes push at once. A write not yet pushed is lost if the tab closes.
  expo-sqlite on web needs `SharedArrayBuffer`, so the page must be cross-origin isolated (COOP
  `same-origin`, COEP `require-corp`). Its worker also creates an empty OPFS pool; no patient data goes
  there.
- **Linking:** a browser registers only when the patient presses "Start a new account" on the `link`
  route (decided 2026-12-03); that account lives in this browser, is always kept in localStorage, and
  can be added to a phone later with a link code. Otherwise `SessionManager` with `canRegister: false`
  throws `NotLinkedError` until a link code from Settings on the phone is entered on the `link` route; the root
  Stack shows only `link` and the emergency route until then. "Keep this computer linked" puts the device
  secret, account id and refresh token in localStorage, otherwise sessionStorage; the access token stays
  in memory. When the server no longer knows the device, the browser forgets the link and returns to the
  link screen. Settings on web has "Unlink this computer" instead of "Use my existing account".
- **Features:** onboarding is skipped (the phone set the account up). Reminders and background refresh are
  absent, with a line saying they come from the phone app. The report prints the same HTML from a hidden
  iframe (print or save as PDF). The hospital map uses MapLibre GL JS with the same OpenFreeMap style,
  hidden from screen readers and the keyboard; directions open Google Maps. The emergency screen keeps
  the call button first and lists the contacts as `tel:` links; SMS, contact picking and location
  sharing are named as phone-app features. Date and time pickers are labelled selects, because browser
  inputs follow the browser's locale (12-hour time and Western digits are not guaranteed there).
- **RTL:** `<html lang dir>` is set from the language and on every change; directional icons mirror from
  the language. Fonts load at runtime under the token family names.
- **Headers:** `scripts/web-headers.mjs` writes `serve.json` next to the export: the CSP (`script-src
  'self' 'wasm-unsafe-eval'`, blob workers for MapLibre, `style-src 'unsafe-inline'` for react-native-web
  and the print view, `connect-src` limited to the API origin and the tiles), COOP, COEP, CORP,
  `nosniff`, `no-referrer`, no-cache on pages and a year of caching for the hashed `_expo/` and `assets/`.
- **Commands:** `npm run web:export` (with `HEARTBP_API_BASE_URL`; `--clear` so a cached config cannot
  keep an old API URL), `npm run web:serve`, `npm run web:smoke` (Playwright, `HEARTBP_WEB_URL` and
  `HEARTBP_API_BASE_URL`; prints step results only). For live development, run `expo start --web` on one
  port and `node scripts/web-dev-proxy.mjs <port> <dev port>` in front of it: Expo's dev server cannot
  add the isolation headers to the page. `node scripts/open-linked-browser.mjs <web> <api>` opens a
  browser linked to a throwaway account without showing the code.
- **Tests:** Jest has a `native` and a `web` project; web tests are `*.test.web.ts(x)` under jest-expo's
  web preset, so the native suites run exactly as before.

## Readings, targets and the crisis path (decided 2026-11-28)

- `features/readings`: `bp_readings` and `bp_targets` sync through the shared `upsertEntity` helper in
  `core/network/sync-entity.ts`, which the medication schedule entity uses too. The audit log
  (`core/audit`) is synced the same way and written in the same SQLite transaction as its event
  (heartbp-clinical-safety §8).
- Evaluation is `domain/evaluate-reading.ts`, the same rules as the Go `internal/alerts`, tested against
  the shared case table. Every number comes from `assets/clinical/default_categories.json`.
- Entry: numbers are parsed with `westernDigits`, so Arabic-Indic and Persian digits from an Arabic
  keyboard count. The reject tier blocks; the confirm tier asks "please check this value" and saves.
- A reading above the crisis level opens `/reading/urgent` at once. Any red flag goes straight to
  `/emergency`; none waits the cited minute and remeasures; still that high says to contact the doctor
  now. The call button is on screen in every step.
- Symptom entry (2026-11-29): `RedFlagList` is the one list of red flags, used by the urgent screen and
  by `/symptoms`, which Today and the reading form offer as "I have symptoms". A red flag writes
  `emergency_started` and opens `/emergency` at once; "None of these" goes back with a note to contact
  the doctor if unwell. Only the red flags are offered; symptoms are not stored beyond that audit row.
- `/emergency` is a root `Stack.Screen` outside every `Stack.Protected`. It reads the emergency number
  from kv-store (`features/emergency/data`), never from the database or the network, writes
  `call_launched` best-effort and opens `tel:`.
- The emergency number: a patient-confirmed number in kv-store, else the sourced default for the
  device region (only Egypt so far), else none, and the dialer opens empty.
- The daily measuring reminder is part of the one reminder plan (`planReminders`, id
  `reminder-measure-daily`, its own generic text). The scheduler reads its time from kv-store on every
  run, so the background task keeps it too; tapping it opens `/reading/new`.

## Emergency contacts and the persistent button (decided 2026-11-29)

- Every `Screen` (and so every `StatusMessage`) ends with `EmergencyBar` from `core/ui`, outside the
  scroll view, so it stays in one place. It opens `/emergency`. The root `ErrorBoundary` passes
  `emergencyAction` so the bar dials directly, because the router may be what failed. The emergency
  screen does not use `Screen` and has no bar. `test/screen-checks.ts` asserts the bar on every
  screen a test renders.
- `features/emergency`: `emergency_contacts` (name, E.164 number) syncs through `upsertEntity`. Numbers
  are normalized on the device with `libphonenumber-js/max` (the default `min` metadata checks only the
  length, the server's library checks the digits too), a number without + read as the device region.
  The contacts screen (`/emergency-contacts`, from Settings) adds by typing or from the address book,
  removes, and holds at most `maxEmergencyContacts`. It is also where location permission is asked,
  after its explanation.
- The emergency screen reads contacts best-effort straight from the database (it sits outside the
  data provider), takes location only if already allowed, and "Alert my contacts" opens one SMS
  composer (expo-sms) for every contact, with the help sentence and a `maps.google.com/?q=lat,lng`
  link to 5 decimals. Platform APIs sit behind adapters: `core/location.ts` (shared with hospitals)
  and `features/emergency/data` (`emergency-sms.ts`, `address-book.ts`), and tests replace the modules
  at their boundary (`test/fakes/expo-location.ts`, `expo-sms.ts`, `expo-contacts.ts`).
- Hospitals (`features/hospitals`): the bundled OpenStreetMap extract, listed by straight-line
  distance when location is already allowed or the patient taps "Sort by distance from me", by name
  otherwise; search by Arabic or English name; a filter for `emergency=yes`. The list is the
  accessible path to every hospital: the MapLibre map is hidden from screen readers. The map style is
  fetched from OpenFreeMap and its place labels set to the app language; when it cannot load, the
  screen says the map needs the internet and the list keeps working. Details show the name in the app
  language (then the other, then OSM's default name), distance, a call button only when a number is
  known, and directions in Apple Maps (iOS) or Google Maps (Android). The only OpenStreetMap credit is
  the line under the map (decided 2026-12-04 by the product owner, who removed the data notice and
  the data-file share).
  Regenerate the data with `npm run hospitals` (Overpass API, pinned endpoint).

## Onboarding (decided 2026-11-29)

- `(main)/_layout.tsx` shows `onboarding` under `Stack.Protected guard={!done}` and
  `(tabs)` under `guard={done}`. Onboarding sits inside `(main)` so it shares the one migration gate
  and `DataServicesProvider`. Other `(main)` routes stay registered and reachable.
- "Onboarding done" is its own context (`core/onboarding.tsx`), kept in kv-store and cleared by
  `resetDevice` ("Delete my data"): contacts belong to the account, so the next account on the phone
  sets up its own. Language and the emergency number belong to the device and stay.
- Steps: welcome (start or skip all), the emergency number, emergency contacts and location, then
  reminders (platform rule 3). Each reuses its normal screen with an `onContinue`/`onDone` prop
  that adds a secondary Continue, so each screen keeps one primary action. Every step can be
  skipped and carries the emergency button.
- Today shows `SetupPrompts` (from `features/emergency/ui`) while the number is unconfirmed or
  there are no contacts. They are links only and never ask for a permission.

## History (decided 2026-11-29)

- `features/history` owns the History tab: a 7- or 30-day period, the blood pressure average for it,
  a chart, a text row per day, and dose adherence (taken, skipped, missed; pending is not counted)
  above the dose list (`DoseHistoryList` from `features/medications/ui`).
- Daily values are per local calendar day, rounded half away from zero (`roundMeasure`, the one
  rounding rule). The period average weighs each reading once, not each day.
- The chart is plain views, no chart library: one bar per day from the average diastolic to the
  average systolic, the patient's upper systolic target as a dashed line, axis in whole tens. It is an
  LTR view like every reading, its height is the `chartHeight` token, it has one accessibility label,
  and the day rows below carry every value for screen readers. It shows values and the target only,
  never a category (heartbp-clinical-safety §5).
- The doctor report (`/report`, from History): a 7-, 30- or 90-day PDF built offline from the local
  copy. `domain/report.ts` computes the summary (pure), `domain/report-html.ts` builds the HTML
  (pure, every text value through `escapeHtml`, `lang` and `dir` from the app language, the Arabic
  Noto Sans files embedded as `data:` fonts because the Android web view prints with no base URL),
  and `data/report-file.ts` prints, shares and deletes. The PDF lives only in `cache/reports` and is
  deleted when the share sheet closes, before the next report and on "Delete my data". An empty period makes
  no PDF. Readings show the same status as in the app; a guideline range is always named with its
  organisation, and no target set is stated (heartbp-clinical-safety §5).

## Routing

- expo-router with `typedRoutes` (on in the SDK 58 template). Navigate with typed `Link` and
  `router.push`, never with string-built paths.
- The root Stack always shows `(main)` and `emergency`; there is no auth guard. The onboarding guard
  inside `(main)` uses `<Stack.Protected guard={…}>`.
- **Every `Stack.Protected` names its `redirectTo`, and `(main)` exports `unstable_settings = { anchor:
  '(tabs)' }` (decided 2026-12-15).** Without them a guarded route falls back to the first unguarded
  route in file order: from 2026-11-29 a first start never showed onboarding, and once `about.tsx`
  existed it opened on About with no tabs and no way back. The anchor also keeps Home under a page opened
  cold from a link or a notification, so back returns there. `src/core/onboarding.test.tsx` renders the
  real `(main)` layout module (with its settings) next to a sibling route to keep this from coming back.
- Pushed pages render `<Screen back>`: a back control ("رجوع"/"Back" with a mirrored arrow) at the start of
  the top bar, the emergency button at the end, and the page title as the large heading below. Back goes
  to the page underneath, or Home when the page was opened cold (`leavePage` in `core/ui/back-button.tsx`).
  Tab screens, onboarding steps and the gate messages have no back control. Android back and the iOS
  swipe are the native stack's own.
- `/emergency` is a full-screen page with a Close control at the top end, not a modal: the nearest
  hospitals open on top of it, which a native modal would complicate on iOS. The close bar comes after
  the content in the tree (the screen is `column-reverse`) so the call button stays first in reading
  order.
- **The emergency route is never blocked** (heartbp-clinical-safety §4):
  - `/emergency` is a `Stack.Screen` in the root layout, **outside every `Stack.Protected` block**.
    Expo Router includes every route unless a Protected block excludes it.
  - The root layout renders its Stack immediately. It does not wait for migrations, fonts, the device
    account or sync. The migration gate (`useMigrations`) runs in the `(main)` layout.
  - The emergency screen reads emergency contacts best-effort. If the database is not ready or fails,
    it still shows the call button, and "Alert my contacts" opens an empty SMS composer.
  - The root `ErrorBoundary` and the migration-failure screen show a localized message, a retry button
    and the emergency call button. They never show `error.message`.
- Five tabs (decided 2026-12-11): `index` (Home), `readings` (which holds the former History), `medications`, `assistant` and `more` (the former Settings). `/history` and `/settings` stay as redirect routes to `/readings` and `/more`; `/hospitals` is a pushed screen reached from Home and More. `core/ui/destinations.ts` is the one list that the bottom bar, the side navigation and the section highlighting read. Every `Screen` carries the emergency button in its top bar.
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
- **Plural support (decided 2026-12-10):** i18next uses `Intl.PluralRules`, which Hermes may lack;
  without it i18next silently uses a rule that never selects `_few` or `_many`. `core/i18n/intl-polyfills.ts`
  loads the FormatJS `polyfill.js` entries (each installs only when the runtime lacks the API) with the
  ar and en plural data, and `i18n.ts` imports it first. A unit test checks the Arabic forms.
- **Language:** the device language if it is Arabic or English (from `expo-localization`
  `getLocales()`), otherwise Arabic. A choice made in settings is stored in kv-store and wins
  (`core/i18n/language-setting.ts`, read by `startupLanguage` when i18n starts). The switch is in Account. `chooseLanguage` stores the choice and calls `applyLayoutDirection`,
  which sets `forceRTL` before it reloads, so the restarted app needs no second reload. Reminder
  signatures include the wording, so a language change redoes reminders already scheduled.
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
- Numbers, dates and times go through `core/i18n/format.ts`, built on `Intl` with
  `numberingSystem: 'latn'` and the `-u-nu-latn` locale extension: Western digits in every language
  (heartbp-conventions). Hermes ignores `numberingSystem` in `Intl.DateTimeFormat` on iOS, so
  `format.ts` also maps any Arabic-Indic digits to Western. Times are 12-hour (ص/م in Arabic, AM/PM in
  English). Unit tests assert the digits and markers, and that no translation holds Arabic-Indic
  digits. A time with its marker follows the paragraph direction; it is not forced LTR.
- LTR fragments inside Arabic text (phone numbers, `120/80`) are wrapped in Unicode isolates
  (U+2066 … U+2069) by one helper, `isolateLtr()`. Blood pressure values and charts render in an LTR
  `View` (`style={{ direction: 'ltr' }}`).

## Platform rules (summary)

- **Medication reminders:** expo-notifications local schedules. Declare `SCHEDULE_EXACT_ALARM`, never
  `USE_EXACT_ALARM`. Use `delivery: 'alarmClock'` when the exact-alarm permission is granted, and
  `bestEffort` with a visible notice when it is not. One repeating trigger per dose time (details and
  limit math in the platform reference). Reconcile from SQLite on start, on return to foreground and
  after a timezone change; a background task also refreshes it, best-effort.
- **Readings** are entered by hand only.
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
| flows | Maestro (`mobile/maestro/`, run with `maestro test mobile/maestro` against an installed build, in airplane mode so no run registers a patient on the server) | First start, every tab, back from a page, the emergency screen, the privacy page. Medication reminder and reading entry stay manual. |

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
