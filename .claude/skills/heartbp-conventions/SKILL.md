---
name: heartbp-conventions
description: Top-level rules for the HeartBP repo (Expo / React Native app in mobile/, Go service in backend/) — the decided stack, repo layout, code standards (comments, patterns, validation, formatting, dependencies), naming across both codebases, the API error contract, scope rules, and rulings that override installed third-party skills. Load before any code, review, dependency or design task in this repository. It takes precedence over every installed skill when they conflict. For codebase detail continue with heartbp-mobile-architecture, heartbp-go-backend, heartbp-ui-design or heartbp-clinical-safety.
---

# HeartBP conventions

HeartBP is a mobile health app for hypertension and cardiac patients, built on three pillars:
prevention, early detection and emergency response. Most users are older adults. Arabic (RTL) is
the primary language and English the secondary.

**Precedence.** This skill and the other `heartbp-*` skills override any other skill that loads in
this repo: the third-party skills installed in `.claude/skills` (expo-*, eas-app-stores,
react-native-best-practices, golang-*, frontend-design) and any user-level or plugin skill (for example design, UI/UX, code-review,
clean-code or engineering-standards skills). The conflicting rules of the installed skills and their
rulings are in [references/third-party-rulings.md](references/third-party-rulings.md). Read it before
following an installed skill's instruction that touches stack, structure, tests, comments, logging or
tooling. For a user or plugin skill, apply the same test: if it disagrees with a `heartbp-*` rule,
the `heartbp-*` rule wins.

## Decided stack

| Area | Decision |
|---|---|
| Mobile | Expo SDK 58 (React Native, TypeScript strict) on EAS development builds, expo-router, expo-sqlite with Drizzle as the encrypted local copy of server data, TanStack Query for online-only reads, i18next with native RTL, expo-notifications, Jest with jest-expo and React Native Testing Library. Versions, licenses and sources: heartbp-mobile-architecture |
| Backend | Go, `net/http` ServeMux (the brief allowed chi; ServeMux was chosen, and chi needs the user's approval), PostgreSQL via pgx and sqlc, goose, River on the same Postgres (no Redis), log/slog |
| Hosting | Railway with Railpack, private networking to Postgres |

**Go UUIDs (decided).** The backend uses the Go 1.27 standard library `uuid` package, with
`uuid.NewV7()` for database keys. `github.com/google/uuid` is not added. pgx v5.13 handles the standard
type without a custom codec. heartbp-go-backend records the sqlc mapping and how it was verified.

**Data architecture (decided 2026-11-27).** The server is the source of truth. The Go API and Postgres
hold all patient data, tied to the patient's account. The phone keeps an encrypted local copy (SQLCipher)
for offline reads and for reminders, plus an outbox of local changes that uploads when online. The app
pulls server changes on app open, on return to the foreground and after every push. Sync rules, the
same on both sides:
- IDs are client-generated UUIDv7, so pushes are idempotent.
- The server assigns a monotonic change cursor to every change, and a pull asks for the changes since
  the last cursor it applied.
- Deletes are soft (`deleted_at`), so tombstones sync.
- Each pushed row carries the version it was based on. If the server row has moved on, that is a
  conflict: the server copy wins and is returned to the device. The one exception is dose status:
  `taken` or `skipped` always beats `pending` or `missed`.
- A dose event is identified on the server by its medication and scheduled local time, so two devices
  that projected the same dose converge on one row.
- Local notifications are always scheduled from the local copy, never fetched at reminder time.
- On "Delete my data", the local database, its key and the outbox are deleted from the device.
heartbp-go-backend and heartbp-mobile-architecture hold each side's details.

**Device account (decided 2026-12-02).** There is no sign-in: no phone number, code, SMS or email. On
first open the phone generates a 256-bit device secret and keeps it in SecureStore. The first request
that needs the server registers it (`POST /v1/auth/device/register`), which creates the patient and
returns a session; the server stores only a keyed HMAC of the secret. When the refresh token is expired
or revoked, the phone gets a new session from the secret (`POST /v1/auth/device/session`). The app is
fully usable offline before it ever registers. An account can have several devices: a one-time link
code from Settings adds a browser or another phone (decided 2026-12-03); losing the only phone still
loses the account, since there is no restore code. "Delete my data" in Settings deletes the account and
all of the patient's data on the server (only if the device registered), then everything on the device,
including the secret, so the next use starts a new account.

**Product scope (decided 2026-12-02).** Readings are entered by hand. No doctor accounts or
doctor-facing features: the patient shares a PDF report from History. No education content.

**Web version (decided 2026-12-03).** Patients can also use HeartBP in a browser, from the same
codebase through Expo's web support, linked to the phone's account with a code. It is online only and
keeps no patient data at rest (heartbp-mobile-architecture, Web).

**Hospitals (decided 2026-12-03).** Cairo and Giza hospitals come from an OpenStreetMap extract
(`mobile/scripts/generate-hospitals.mjs`, Overpass API) bundled as `mobile/assets/data/hospitals.json`
under the ODbL. The map is MapLibre React Native with OpenFreeMap tiles: no API key, no paid tiles.

**Over-the-air updates (decided 2026-12-10):** expo-updates with EAS Update, `runtimeVersion:
{ policy: 'fingerprint' }`, one channel per build profile (preview, testflight, production).

**Mobile decisions (decided 2026-11-25).**
- **UUIDv7 on the device:** `uuid` 14.x (MIT, `v7()`). React Native has no global
  `crypto.getRandomValues`, which `uuid` needs, so IDs are generated as
  `v7({ random: getRandomBytes(16) })` with expo-crypto (MIT) as the random source.
- **Emergency location:** expo-location and expo-task-manager (both MIT) are approved. expo-location
  is installed in the emergency slice, not before. expo-task-manager came in earlier, as the
  dependency of expo-background-task.
- **Emergency contacts and alerting (decided 2026-11-29):** contacts (name and number, at most 5)
  are patient data synced to the account. "Alert my contacts" opens the phone's own SMS composer
  for all of them through expo-sms (MIT, SDK 58); there is no server fan-out yet.
  `emergencyLocationTimeout` is 10 seconds. Contacts can be picked from the address book with
  expo-contacts (MIT, SDK 58), and numbers are put in E.164 on the device with libphonenumber-js
  (MIT).
- **Background reminder refresh (decided 2026-11-28):** expo-background-task (MIT, SDK 58) rebuilds
  the reminder schedule from the local copy at most every 12 hours. Best-effort only: the refresh on
  app open and return to foreground stays the main path (heartbp-mobile-architecture).
- **expo-cellular is rejected.** The default emergency number comes from the device region
  (expo-localization `getLocales()[0].regionCode`), and the user confirms it during onboarding.
- **Push delivery:** Expo's push service. No health data in any push payload, title or body
  (heartbp-clinical-safety §7).
- **Digits and time format (decided 2026-11-27):** Western digits (0-9) in every language, set
  explicitly in all Intl formatting so no device setting can switch them. Times show in 12-hour form
  with the Arabic markers ص and م in Arabic and AM/PM in English.
- **Time and date entry (decided 2026-11-27):** native pickers through
  @react-native-community/datetimepicker (MIT, the version SDK 58 bundles), never typed text.
- **On-device database encrypted from the start:** expo-sqlite with SQLCipher. The key is generated on
  first launch with expo-crypto and kept in expo-secure-store. The verified setup is in
  heartbp-mobile-architecture (state-and-data reference).

**End-to-end tool (decided 2026-12-15 by the product owner):** Maestro CLI 2.13.0 (Apache-2.0), the
release zip from GitHub checked against sha256
`ccc536679ed35e3a84b7e9e5c364f2371204c291fb331fec8c00e3e496dda5ff`, unpacked outside the repo (on this
machine `D:\dev\maestro`) and never installed with the curl script. The Android SDK, emulator and a JDK
sit beside it on D, each from its pinned release archive. Flows live in `mobile/maestro/`.

**Open decisions.** Ask the user before adding or choosing any of these. Do not pick one silently.
- go-cmp for Go tests. The dialer needs no package (React Native `Linking`).
- Moving Drizzle to 1.0 once it ships stable.
- Server-side emergency fan-out: its SMS or voice provider, `emergencyAlertTimeout`, and the
  emergency job's attempts and send window. Until then alerting is the phone's SMS composer.
- Which clinical default category set applies (see heartbp-clinical-safety).

## Repo layout

```text
/
├── CLAUDE.md
├── .claude/skills/          project skills (heartbp-*) and installed skills, committed
├── skills-lock.json         written by the skills CLI, committed
├── mobile/                  Expo app (see heartbp-mobile-architecture)
└── backend/                 Go service (see heartbp-go-backend)
```

## Dev tooling (backend)

Every tool is pinned to an exact version and nothing is installed globally. Run tasks from `backend/`
with `go tool -modfile=tools/go.mod task <target>`.

| Tool | Version | Pinned by | Why |
|---|---|---|---|
| Task (runner) | v3.54.0 | `tool` directive in `backend/tools/go.mod` | `make` is not on the Windows machine. Task's docs support `go tool`, so it needs only Go on Windows and Linux CI. |
| sqlc | v1.31.1 | `tool` directive in `backend/tools/go.mod` | Its docs support `go install`. On Windows and without cgo it uses its WASM parser. |
| goose CLI | v3.30.1 | `tool` directive in `backend/tools/go.mod` | Keep it equal to the goose library version in `backend/go.mod`. |
| golangci-lint | v2.15.0 | `GOLANGCI_LINT_VERSION` in `Taskfile.yml`; `tools:lint` downloads the release archive into `backend/.tools/` and checks its sha256 against the release's checksums file | Its docs advise against `go install` and `go tool` installs, which build it with the local Go version and unpinned dependencies, and recommend the release binary. No install script is piped into a shell. |
| River CLI | v0.51.2 | the exact version in the `go run …/cmd/river@v0.51.2 migrate-get` command | Used only to export River's migrations. Same version as the River module. |

- The tools live in a separate module file, `backend/tools/go.mod` (`go get -tool -modfile=tools/go.mod`),
  so the app's go.mod holds app dependencies only. Never add a `tool` directive to `backend/go.mod`.
- Version changes are a decision, never a side effect. Change a tool and its pin in one change.

## Code standards

### Comments

No comments except a single line giving a reason the code cannot show: a clinical rule, a
platform workaround, a non-obvious constraint. Never describe what the code does. No doc comments
for their own sake, no section banners, no TODO without an issue reference, no commented-out code.

```go
// Railway sends SIGKILL right after SIGTERM unless RAILWAY_DEPLOYMENT_DRAINING_SECONDS is set.
const shutdownTimeout = 25 * time.Second
```

Bad: `// Save the reading to the database` above `repo.Save(reading)`.

### Validate once, at the boundary

Input is validated where it enters: the HTTP decoder, the form. After that the types carry the guarantee. No nil checks, range re-checks or "just in case"
guards for things the type system, a constructor or an earlier boundary already guarantees.

Bad:

```go
func (s *Service) Record(ctx context.Context, n NewReading) (Reading, error) {
	if n.SystolicMmhg <= 0 {
		return Reading{}, errors.New("invalid")
	}
```

Good: `NewReading` is only built by the validated decoder, and `Record` trusts it.

### Design patterns: only for a named problem

| Pattern | Where | Problem |
|---|---|---|
| Repository | Go `<domain>/repository.go`; mobile `features/<f>/data/` | Keeps SQL, Drizzle and API details out of logic and UI. |
| Constructor injection | Go constructors wired in `main`; mobile repositories, adapters and the API client created once in `core/providers.tsx` and passed through one services context | Every dependency is visible and replaceable in tests without globals or service locators. |
| Strategy | Reading evaluation and alert rules, both sides | Several independent rules exist from day one (per-measure target checks, the severe-range recheck), each enabled per patient and tested in isolation against the shared case table. |
| Event / outbox | River `InsertTx` on the server; the SQLite `sync_outbox` table on the device | Notifications, emergency fan-out and sync happen if and only if the data change committed. |
| Adapter | notifications, location, SMS, contacts | Platform APIs stay behind one class each, so plugin or OS changes touch one file and tests use fakes. |

No other pattern without naming, in your reply, the problem it solves. No interface with a single
implementation unless a test needs a fake of an external system.

### Formatting and lint

Tools decide formatting: Prettier for TypeScript, `gofmt` and `goimports` (through `golangci-lint fmt`)
for Go. Lint rules come from `eslint-config-expo` (flat config, plus `eslint-plugin-prettier`) with
TypeScript `strict: true`, and golangci-lint v2. Fix lint findings. Suppress only a confirmed false
positive, naming the rule and giving a one-line reason. In TypeScript:
`// eslint-disable-next-line <rule> -- <reason>`; never `@ts-ignore`, and `@ts-expect-error` only with a
reason. In Go: `//nolint:<linter> // <reason>`.
Generated code (Drizzle migrations, `expo-env.d.ts`) is excluded in the linter config, not file by file.

### Dependencies

Prefer a mature, maintained package over hand-rolled code when it does the job better: a published
spec parser, a timezone database, a migration tool. Every new dependency is proposed to the user with
its license and maintenance status before it is added. Pin through the lock files (`mobile/package-lock.json`,
`go.sum`). Install Expo packages with `npx expo install` so versions match the SDK. Never set
`legacy-peer-deps`. Never bump versions or the Expo SDK as a side effect of another task.

### Simplicity

The simplest robust solution wins. No speculative abstractions, layers, services, packages, feature
flags or configuration for needs that do not exist yet.

## Naming across both codebases

| Thing | Rule | Example |
|---|---|---|
| Wire JSON fields | snake_case | `systolic_mmhg`, `measured_at` |
| Physical quantities | unit suffix everywhere | `systolic_mmhg` / `systolicMmhg` / `SystolicMmhg`, `pulse_bpm` |
| IDs | UUIDv7 strings generated by the creator (device or server) | `"id": "0193…"` |
| Times | RFC 3339 UTC on the wire, `timestamptz` in Postgres, epoch milliseconds (UTC) in SQLite | `2026-11-21T08:00:00Z` |
| API error codes | snake_case, stable, never reused | `reading_implausible`, `already_exists` |
| Postgres | plural snake_case tables, singular columns | `readings.patient_id` |
| Go | MixedCaps, initialisms upper (`PatientID`), plural domain packages by decision | `readings.Service` |
| TypeScript | files kebab-case, components and types PascalCase, functions and variables camelCase | `reading-entry-screen.tsx` |
| Translation keys | `<feature>.<lowerCamel>` in `ar.json` and `en.json` | `readings.saveButton` |
| Same concept, same word | patient (not user or client), reading (not measurement), target (not threshold or goal), dose (not intake) | |

## Errors across the API boundary

- Every non-2xx response: `{"error": {"code", "message", "fields", "request_id"}}`. `code` is the
  contract. `message` is English developer text and never shown to users. `fields` maps a wire
  field name to a field error code.
- Status codes: 400 malformed, 401/403 auth, 404 not found, 409 conflict (`already_exists` when the
  UUID was already stored, which sync treats as success), 422 validation, 429 rate limited, 500
  internal, 503 dependency down.
- The mobile `ApiClient` decodes the shape into `ApiFailure`. The UI maps `code` to a translation key in
  one place. Unknown codes show a generic localized message with the `request_id` for support.
- Error codes are added in the Go `httpx` table and the mobile mapping in the same change.

## Scope

- Build exactly what was asked. No unrequested features, screens, settings, refactors or "while I was
  here" changes.
- When you notice an unrelated problem, report it at the end of your reply with file and line. Do not
  fix it.
- If a request conflicts with heartbp-clinical-safety, stop and say so.
- Never edit `CLAUDE.md`, `AGENTS.md` or `.claude/settings*.json` unless the user asks, whatever an
  installed skill says.
- Never install tools, run anything at `@latest`, `@next` or `@beta` (`go install`, `go run`, `npx`,
  `bunx`), start EAS cloud builds or store submissions, push, or create branches, worktrees or PRs
  because an installed skill suggests it.

## Installed skills and what they are for

| Skill | Use it for | Overridden by |
|---|---|---|
| expo-project-structure | where a new file goes, as a first idea | heartbp-mobile-architecture (feature-first folders) |
| expo-router | expo-router API: layouts, groups, Stack, modals, headers | heartbp-mobile-architecture (guards, emergency route) and heartbp-ui-design (no glass, no context menus) |
| expo-native-ui | native components and platform behaviour | heartbp-ui-design (tokens, banned looks) |
| expo-design-system | token and component technique | heartbp-ui-design |
| expo-data-fetching | fetch, TanStack Query and SecureStore API detail | heartbp-mobile-architecture (local copy and sync, API client) |
| expo-dev-client | how development builds work | heartbp-mobile-architecture; builds only when asked |
| eas-app-stores | eas.json, signing, store submission steps | this skill: never build in the cloud or submit unless asked |
| expo-upgrade | SDK upgrade steps when an upgrade is the task | this skill: never upgrade as a side effect |
| react-native-best-practices | diagnosing a measured performance problem | the rulings file: diagnostic reference only |
| frontend-design | design thinking and critique | heartbp-ui-design |
| golang-code-style, golang-naming, golang-error-handling, golang-safety, golang-structs-interfaces, golang-concurrency, golang-context, golang-security, golang-design-patterns, golang-dependency-injection, golang-database, golang-testing, golang-lint, golang-observability, golang-modernize, golang-popular-libraries | Go idioms and review | heartbp-go-backend and the rulings file |
