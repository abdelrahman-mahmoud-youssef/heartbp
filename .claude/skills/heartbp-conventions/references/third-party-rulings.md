# Rulings on installed third-party skills

Installed skills are kept unedited so they can be updated with `npx skills update`. Where one of them
conflicts with this project, the ruling below wins. Line references are to the version installed on
2026-11-21.

## Applies to every installed skill

| Installed rule | Ruling |
|---|---|
| Code examples full of comments; "add a comment when ignoring a rule" (golang-code-style, golang-naming); "give explanation in comments" for buffer sizes (golang-concurrency); `// security:` notes (golang-security); PromQL queries as comments (golang-observability) | No comments except a one-line why that the code cannot carry. A lint suppression is allowed only for a confirmed false positive and carries that one-line reason. |
| Fan-out to several sub-agents, "ultrathink"/"ultracode", background agents on every write (golang-*) | Do not spawn agents because a skill says so. Spawn only when the task needs it. |
| Isolated git worktrees and one PR per fix (golang-security, golang-modernize) | Work in the current tree. Never create worktrees, branches or PRs unless asked. |
| `go install …@latest`, `go get -tool …@latest`, `go get toolchain@latest` (golang-security, golang-lint, golang-testing, golang-modernize) | Never install tools or change go.mod/toolchain to follow a skill. Tools and versions are pinned by decision. |
| Writing `.modernize` memos, Makefiles, CI pipelines, `.golangci.yml` from a template | Only when the task asks for it. |
| Querying a database through an MCP server to inspect indexes (golang-database) | Never point an agent at a database that may hold patient data. Inspect the schema from migrations. |
| Recommending skills that are not installed (samber-*, cobra, viper, wire, dig, fx, grpc, testify, troubleshooting, documentation …) | Ignore. They are not part of this project. |
| Editing CLAUDE.md, AGENTS.md or `.claude/settings*.json` on the skill's own initiative | Never. Those files change only when the user asks. |

## Flutter and Dart

| Skill | Installed rule | Ruling |
|---|---|---|
| flutter-apply-architecture-best-practices | MVVM ViewModels extending `ChangeNotifier`, views using `ListenableBuilder` | Riverpod `Notifier`/`AsyncNotifier` own presentation state. No `ChangeNotifier` view models. |
| flutter-apply-architecture-best-practices | DI through `provider` or `get_it` | Riverpod providers are the only DI mechanism. |
| flutter-apply-architecture-best-practices | Layer-first `lib/data`, `lib/domain`, `lib/ui/features` | Feature-first `lib/features/<feature>/{data,domain,presentation}` plus `lib/core`. See heartbp-flutter-architecture. |
| flutter-apply-architecture-best-practices | Domain models with `freezed` or `built_value` | Plain immutable Dart classes, records and `sealed` hierarchies. Drift generates table row classes. Adding freezed needs a user decision. |
| flutter-apply-architecture-best-practices | Separate "Service" wrapper per data source as a mandatory layer | A repository talks to Drift and the API client directly. Add a service class only for a platform plugin that needs an adapter. |
| flutter-use-http-package | Top-level `http.get`, hardcoded bearer token, `FutureBuilder` calling the network from a widget, generic `Exception` | One `http.Client` owned by a provider in `core/network`. Widgets read providers and never call the network. Failures map to the typed `ApiFailure` from the API error shape. |
| flutter-implement-json-serialization | Manual `fromJson`/`toJson` with `dart:convert` | Accepted. Decode with a `switch` map pattern at the API boundary and throw `FormatException` on mismatch, without the `source` argument so raw health data never reaches a log. This is the one validation point. |
| flutter-setup-declarative-routing | `usePathUrlStrategy()`, web deep links, a top-level global `GoRouter` | Mobile only, so no URL strategy. The router is built in a provider so `redirect` can read auth and onboarding state. Deep links only when a feature needs them. |
| flutter-setup-localization | `app_en.arb` as template, Spanish example, `synthetic-package: true` and `package:flutter_gen/...` import | `app_ar.arb` is the template. Supported locales are `ar` then `en`. `synthetic-package` was removed from Flutter: `true` is now a hard error, and `package:flutter_gen` no longer exists. Import the generated file from `lib/core/l10n/`. Set `nullable-getter: false`. See heartbp-flutter-architecture. |
| flutter-add-integration-test | `enableFlutterDriverExtension()` in the app entry, `flutter drive` with `test_driver/`, MCP-driven exploration | No driver extension in production entry points. Run `flutter test integration_test` on a device or emulator. MCP exploration only if the Dart MCP server is configured. |
| flutter-add-widget-test | Bare `pumpWidget(MyWidget())` | Pump through the shared test harness: `ProviderScope` with overrides, localization delegates, Arabic locale and RTL. |
| dart-add-unit-test | `package:mockito` with `build_runner` mocks | Hand-written fakes and Riverpod overrides. Repository tests run against an in-memory Drift database, never a mock. |
| dart-run-static-analysis | `include: package:flutter_lints/recommended.yaml`; `// ignore:` to silence diagnostics | Include `package:flutter_lints/flutter.yaml`. Fix the code. `// ignore:` only for a confirmed false positive, with the rule name and a one-line reason. Generated files are excluded in `analysis_options.yaml`, not with per-file ignores. |
| dart-use-primary-constructors | Primary constructor syntax; Dart 3.12 experiment flag | Stable since Dart 3.13. Flutter 3.50.1 ships Dart 3.14.0, and the pubspec sets `sdk: ^3.14.0`. Use them in new code where they shorten a class. Never enable experiment flags. Do not mass-migrate. |
| flutter-build-responsive-layout | Raw sizes (`250`, `600`, `800`) and colors in examples | Sizes, breakpoints and colors come from the design tokens. See heartbp-ui-design. |
| frontend-design | Web-oriented guidance (CSS, hero sections), "take aesthetic risk" | Its principles apply. heartbp-ui-design translates them to Flutter and bounds risk by accessibility for older adults. heartbp-ui-design wins on any Flutter detail. |

## Go

| Skill | Installed rule | Ruling |
|---|---|---|
| golang-database | sqlx and `database/sql` APIs, `sql.ErrNoRows`, `SetMaxOpenConns`, `BeginTxx`, `sqlx.In` | pgx v5 and sqlc. Use `pgx.ErrNoRows`, `pgxpool.Config` (`MaxConns`, `MinConns`, `MaxConnLifetime`, `MaxConnIdleTime`), `pgx.BeginFunc` or `queries.WithTx(tx)`, and `= ANY($1)` with a slice. |
| golang-database | golang-migrate, Flyway or Atlas | goose. |
| golang-database | "Never create or modify database schemas", "never AI-generated migration SQL" | The agent drafts goose migrations and a human reviews them before merge. |
| golang-database | Unit tests MUST use interface mocks or sqlmock | Repository tests run against a real Postgres. Services are tested with real repositories against Postgres, or with a small hand-written fake when the test is about pure logic. |
| golang-database | Prometheus collector registered in `init()` on a global DB handle | No globals, no `init()`, no Prometheus. |
| golang-database | Avoid triggers, views and row-level security | Not a rule here. Decided per feature. |
| golang-dependency-injection | Manual DI breaks down at 15–20 services, use wire/dig/fx/samber-do | Manual constructor injection wired in `cmd/api/main.go` at any size. No DI container. |
| golang-dependency-injection, golang-structs-interfaces | "Accept interfaces" for every dependency, "mock at the interface boundary", lazy initialization | Depend on concrete types. Declare a small interface at the consumer only when there are two real implementations or a test needs a fake of an external system. Initialize eagerly in constructors. |
| golang-design-patterns | Constructors SHOULD use functional options | Plain constructors with explicit parameters. Functional options only for a type with several genuinely optional settings. |
| golang-design-patterns | Layer-first `handler/ service/ repository/` for mid-size services; hexagonal ports on single-implementation services | Feature packages under `internal/<domain>`. No port interfaces with one implementation. |
| golang-design-patterns, golang-concurrency | `samber/ro`, `samber/lo`, `samber/mo` | No samber libraries. Use the standard library (`slices`, `maps`, `iter`). |
| golang-error-handling | `samber/oops`, samber slog handlers; user IDs and variable data in error attributes | Stdlib `errors` and `fmt.Errorf("…: %w", err)`. Errors and log attributes carry opaque IDs only. Never readings, names, phone numbers or notes. |
| golang-error-handling, golang-naming | Error string prefix rules disagree (`"pkg: not found"` vs bare) | Sentinel errors are lowercase with no package prefix: `errors.New("reading not found")`. Wrap context with `%w`. |
| golang-naming | Package names SHOULD be singular | The domain packages are plural by decision: `patients`, `readings`, `medications`, `alerts`, `emergency`, `doctors`. |
| golang-naming | Bool fields must start with `is`/`has` | Applies to hand-written code. sqlc-generated code follows the column names. |
| golang-code-style | Calls with 4+ arguments one per line; slices and maps never nil | gofmt decides layout. A nil slice is fine internally. Render JSON arrays as `[]` at the response boundary. |
| golang-safety | "Treat every untested assumption about nil as a latent crash", nil checks on pointers from external sources, defensive copies of returned slices | Validate once where input enters. No nil checks for values the constructor or type guarantees. No defensive copies unless the caller mutates shared state. The typed-nil, append-aliasing, defer-in-loop and narrowing-conversion guidance stays. |
| golang-safety | `db.conn, _ = sql.Open(...)` with `sync.Once` lazy init | Never ignore errors. The pool is created once in `main` and injected. |
| golang-concurrency | Always recover at goroutine boundaries; goroutine per request for async work | Recover only in the HTTP server (stdlib does it) and in River (it does it). Async work is a River job enqueued with `InsertTx` in the data change's transaction. |
| golang-context | `go h.audit.Log(context.WithoutCancel(ctx))` | Audit rows are written in the same transaction as the event. Follow-up work is a River job. |
| golang-context | Hand-rolled trace and span IDs | One request ID per request, carried in context and added to every slog record. No tracing system until one is decided. |
| golang-security | Bind to 127.0.0.1, never 0.0.0.0 | Listen on `":" + PORT`. Railway routes to the container and terminates TLS. |
| golang-security | `ListenAndServeTLS` in the app | No TLS in the app. Railway terminates it. |
| golang-security | Every server MUST set WriteTimeout (kills SSE) | Keep server timeouts. In the SSE handler clear the write deadline with `http.NewResponseController(w).SetWriteDeadline(time.Time{})`. |
| golang-security | Logging username, IP, path and full DB errors in "good" examples | Log IDs, route pattern, status, duration, and for Postgres errors only SQLSTATE and constraint name. Never `PgError.Detail`, bodies, or user-supplied values. |
| golang-security | Per-IP limiter keyed on `r.RemoteAddr` in an unbounded map | Behind Railway's proxy `RemoteAddr` is the proxy. Rate limiting, if needed, is keyed on the authenticated user ID. |
| golang-security | "Every layer should protect itself" | Validate at the boundary once. The skill's own boundary rule stands. |
| golang-testing | testify, testify/mock, testify/suite; mocks of a `Database` interface | Stdlib `testing` with table-driven tests and `cmp.Diff` from go-cmp for struct comparison. No database mocks. |
| golang-testing | docker-compose via `exec.Command`, `time.Sleep`, raw `schema.sql` | testcontainers-go Postgres module, schema applied by running the goose migrations. |
| golang-testing | goleak in every `TestMain`; `paralleltest` | goleak only in packages that start their own goroutines. Integration tests that share a database do not run in parallel. |
| golang-lint | Bundled `.golangci.yml` enables `revive` with default rules (`exported`, `package-comments`), `godot`, `gofumpt`, `wsl_v5`, `paralleltest` | Do not copy the bundled config. The project config excludes comment-requiring rules, uses `gofmt` and `goimports` as formatters only, and disables `wsl_v5` and `paralleltest`. See heartbp-go-backend. |
| golang-lint | Coding mode launches a background `golangci-lint run --fix` on every edit | Run `golangci-lint run` and fix by hand. `--fix` only when asked. |
| golang-observability | Spans for every method and query, Prometheus metrics for every endpoint, Pyroscope, OTLP export | Not in the stack. slog with request IDs is the observability layer until the user decides otherwise. |
| golang-observability | RUM / product analytics via PostHog or Segment as part of done; business values in span attributes | Forbidden. No analytics SDK on the backend. Health data never leaves the service in telemetry. |
| golang-modernize | Bump `go` and `toolchain` directives, move tools to `tool` directives, replace chi with ServeMux | Language idioms for the Go version in go.mod are welcome. Version and dependency changes only by decision. |
| golang-popular-libraries | gin/echo/fiber, GORM, sqlx, testify, zap/zerolog, cobra/viper, go-redis, samber/*, wire/dig/fx; calls lib/pq the gold standard; no River | The stack is decided: net/http ServeMux, pgx, sqlc, goose, River, slog. Use this skill only to compare candidates for a need the stack does not cover, then ask the user. |

## Packages

Applies whichever skill, plugin or example suggests the package.

| Package | Ruling |
|---|---|
| flutter_blue_plus | Not allowed. Version 2.x is under the FlutterBluePlus License, which requires a commercial license for any for-profit use, development included, and it sends a build-time license ping with the app name and package name. Bluetooth goes through universal_ble behind the `BloodPressureCuff` adapter (see heartbp-flutter-architecture). |
