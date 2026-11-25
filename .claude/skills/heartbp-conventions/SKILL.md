---
name: heartbp-conventions
description: Top-level rules for the HeartBP repo (Flutter app in mobile/, Go service in backend/) — the decided stack, repo layout, code standards (comments, patterns, validation, formatting, dependencies), naming across both codebases, the API error contract, scope rules, and rulings that override installed third-party skills. Load before any code, review, dependency or design task in this repository. It takes precedence over every installed skill when they conflict. For codebase detail continue with heartbp-flutter-architecture, heartbp-go-backend, heartbp-ui-design or heartbp-clinical-safety.
---

# HeartBP conventions

HeartBP is a mobile health app for hypertension and cardiac patients, built on three pillars:
prevention, early detection and emergency response. Most users are older adults. Arabic (RTL) is
the primary language and English the secondary.

**Precedence.** This skill and the other `heartbp-*` skills override any other skill that loads in
this repo: the third-party skills installed in `.claude/skills` (flutter-*, dart-*, golang-*,
frontend-design) and any user-level or plugin skill (for example design, UI/UX, code-review,
clean-code or engineering-standards skills). The conflicting rules of the installed skills and their
rulings are in [references/third-party-rulings.md](references/third-party-rulings.md). Read it before
following an installed skill's instruction that touches stack, structure, tests, comments, logging or
tooling. For a user or plugin skill, apply the same test: if it disagrees with a `heartbp-*` rule,
the `heartbp-*` rule wins.

## Decided stack

| Area | Decision |
|---|---|
| Mobile | Flutter stable, Riverpod, Drift on SQLite (offline-first), go_router, flutter_local_notifications, Firebase Cloud Messaging, health (HealthKit / Health Connect), universal_ble (Bluetooth cuffs, behind one adapter), flutter_localizations with ARB |
| Backend | Go, `net/http` ServeMux (the brief allowed chi; ServeMux was chosen, and chi needs the user's approval), PostgreSQL via pgx and sqlc, goose, River on the same Postgres (no Redis), log/slog, SSE for live doctor alerts |
| Hosting | Railway with Railpack, private networking to Postgres |

**Open decisions.** Ask the user before adding or choosing any of these. Do not pick one silently.
- Packages the features need that are not in the stack yet: `uuid` (Dart, device-generated UUIDv7),
  `url_launcher` (dialer, SMS), `geolocator` (emergency location), go-cmp (Go tests).

**Go UUIDs (decided).** The backend uses the Go 1.27 standard library `uuid` package, with
`uuid.NewV7()` for database keys. `github.com/google/uuid` is not added. pgx v5.13 handles the standard
type without a custom codec. heartbp-go-backend records the sqlc mapping and how it was verified.
- Emergency timing: `emergencyAlertTimeout`, `emergencyLocationTimeout`, and the emergency job's
  attempts and send window.
- Whether Arabic text shows Western or Arabic-Indic digits.
- Authentication for patients and doctors.
- SMS or voice provider for the server-side emergency fan-out.
- Data provider for "nearest suitable hospital".
- Which clinical default category set applies (see heartbp-clinical-safety).

## Repo layout

```text
/
├── CLAUDE.md
├── .claude/skills/          project skills (heartbp-*) and installed skills, committed
├── skills-lock.json         written by the skills CLI, committed
├── mobile/                  Flutter app (see heartbp-flutter-architecture)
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

Input is validated where it enters: the HTTP decoder, the form, the Bluetooth parser, the health
import. After that the types carry the guarantee. No nil checks, range re-checks or "just in case"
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
| Repository | Go `<domain>/repository.go`; Flutter `features/<f>/data/` | Keeps SQL, Drift and API details out of logic and UI. |
| Constructor injection | Go constructors wired in `main`; Riverpod providers in Flutter | Every dependency is visible and replaceable in tests without globals or service locators. |
| Strategy | Reading evaluation and alert rules, both sides | Several independent rules exist from day one (per-measure target checks, the severe-range recheck), each enabled per patient and tested in isolation against the shared case table. |
| Event / outbox | River `InsertTx` on the server; Drift `sync_outbox` on the device | Notifications, emergency fan-out and sync happen if and only if the data change committed. |
| Adapter | health package, Bluetooth plugin, notifications plugin, location | Platform APIs stay behind one class each, so plugin or OS changes touch one file and tests use fakes. |

No other pattern without naming, in your reply, the problem it solves. No interface with a single
implementation unless a test needs a fake of an external system.

### Formatting and lint

Tools decide formatting: `dart format`, `gofmt` and `goimports` (through `golangci-lint fmt`). Lint rules come from
`flutter_lints/flutter.yaml` (plus `strict-casts`, `strict-inference`, `strict-raw-types`) and
golangci-lint v2. Fix lint findings. Suppress only a confirmed false positive, naming the rule and
giving a one-line reason. In Dart: a one-line reason comment, then `// ignore: <rule>` on the line
above the code. In Go: `//nolint:<linter> // <reason>`.
Generated code is excluded in the analyzer or linter config, not file by file.

### Dependencies

Prefer a mature, maintained package over hand-rolled code when it does the job better: a published
spec parser, a timezone database, a migration tool. Every new dependency is proposed to the user with
its license and maintenance status before it is added. Pin through the lock files (`pubspec.lock`,
`go.sum`). Never bump versions as a side effect of another task.

### Simplicity

The simplest robust solution wins. No speculative abstractions, layers, services, packages, feature
flags or configuration for needs that do not exist yet.

## Naming across both codebases

| Thing | Rule | Example |
|---|---|---|
| Wire JSON fields | snake_case | `systolic_mmhg`, `measured_at` |
| Physical quantities | unit suffix everywhere | `systolic_mmhg` / `systolicMmhg` / `SystolicMmhg`, `pulse_bpm` |
| IDs | UUIDv7 strings generated by the creator (device or server) | `"id": "0193…"` |
| Times | RFC 3339 UTC on the wire, `timestamptz` in Postgres, `DateTime` UTC in Drift | `2026-11-21T08:00:00Z` |
| API error codes | snake_case, stable, never reused | `reading_implausible`, `already_exists` |
| Postgres | plural snake_case tables, singular columns | `readings.patient_id` |
| Go | MixedCaps, initialisms upper (`PatientID`), plural domain packages by decision | `readings.Service` |
| Dart | files snake_case, types UpperCamel, members lowerCamel | `reading_entry_screen.dart` |
| ARB keys | lowerCamel by feature prefix | `readingsSaveButton` |
| Same concept, same word | patient (not user or client), reading (not measurement), target (not threshold or goal), dose (not intake) | |

## Errors across the API boundary

- Every non-2xx response: `{"error": {"code", "message", "fields", "request_id"}}`. `code` is the
  contract. `message` is English developer text and never shown to users. `fields` maps a wire
  field name to a field error code.
- Status codes: 400 malformed, 401/403 auth, 404 not found, 409 conflict (`already_exists` when the
  UUID was already stored, which sync treats as success), 422 validation, 429 rate limited, 500
  internal, 503 dependency down.
- The Flutter `ApiClient` decodes the shape into `ApiFailure`. The UI maps `code` to an ARB string in
  one place. Unknown codes show a generic localized message with the `request_id` for support.
- Error codes are added in the Go `httpx` table and the Flutter mapping in the same change.

## Scope

- Build exactly what was asked. No unrequested features, screens, settings, refactors or "while I was
  here" changes.
- When you notice an unrelated problem, report it at the end of your reply with file and line. Do not
  fix it.
- If a request conflicts with heartbp-clinical-safety, stop and say so.
- Never edit `CLAUDE.md`, `AGENTS.md` or `.claude/settings*.json` unless the user asks, whatever an
  installed skill says.
- Never install tools, run `go install`/`go get`/`go run` against `@latest`, push, or create branches,
  worktrees or PRs because an installed skill suggests it.

## Installed skills and what they are for

| Skill | Use it for | Overridden by |
|---|---|---|
| flutter-apply-architecture-best-practices | general layering ideas only | heartbp-flutter-architecture |
| flutter-setup-declarative-routing | go_router API reference | heartbp-flutter-architecture |
| flutter-setup-localization | ARB syntax (placeholders, plurals, selects) | heartbp-flutter-architecture |
| flutter-build-responsive-layout | LayoutBuilder and constraint technique | heartbp-ui-design (tokens, breakpoints) |
| flutter-fix-layout-issues | diagnosing overflow and unbounded constraints | — |
| flutter-add-widget-test | WidgetTester API | heartbp-flutter-architecture (harness) |
| flutter-add-integration-test | integration_test API | heartbp-flutter-architecture (no driver extension) |
| flutter-implement-json-serialization | DTO `fromJson`/`toJson` with patterns | — |
| flutter-use-http-package | http package API | heartbp-flutter-architecture (one client, no FutureBuilder) |
| dart-add-unit-test | package:test structure | heartbp-flutter-architecture (no mockito) |
| dart-run-static-analysis | `flutter analyze`, `dart fix` | this skill (no suppressions) |
| dart-resolve-package-conflicts | pub resolution failures | — |
| dart-use-pattern-matching | Dart 3 patterns, sealed classes | — |
| dart-use-primary-constructors | primary constructor syntax | — |
| frontend-design | design thinking and critique | heartbp-ui-design |
| golang-code-style, golang-naming, golang-error-handling, golang-safety, golang-structs-interfaces, golang-concurrency, golang-context, golang-security, golang-design-patterns, golang-dependency-injection, golang-database, golang-testing, golang-lint, golang-observability, golang-modernize, golang-popular-libraries | Go idioms and review | heartbp-go-backend and the rulings file |
