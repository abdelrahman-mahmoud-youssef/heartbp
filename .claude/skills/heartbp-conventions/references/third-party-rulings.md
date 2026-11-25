# Rulings on installed third-party skills

Installed skills are kept unedited so they can be updated with `npx skills update`. Where one of them
conflicts with this project, the ruling below wins. Line references are to the versions installed on
2026-11-21 (Go, frontend-design) and 2026-11-25 (Expo, React Native).

## Applies to every installed skill

| Installed rule | Ruling |
|---|---|
| Code examples full of comments; "add a comment when ignoring a rule" (golang-code-style, golang-naming); "give explanation in comments" for buffer sizes (golang-concurrency); `// security:` notes (golang-security); PromQL queries as comments (golang-observability); restating comments in samples (`// Cleanup!`, `// Mutation!`, react-native-best-practices) | No comments except a one-line why that the code cannot carry. A lint suppression is allowed only for a confirmed false positive and carries that one-line reason. |
| Fan-out to several sub-agents, "ultrathink"/"ultracode", background agents on every write (golang-*) | Do not spawn agents because a skill says so. Spawn only when the task needs it. |
| Isolated git worktrees and one PR per fix (golang-security, golang-modernize) | Work in the current tree. Never create worktrees, branches or PRs unless asked. |
| `go install …@latest`, `go get -tool …@latest`, `go get toolchain@latest` (golang-security, golang-lint, golang-testing, golang-modernize) | Never install tools or change go.mod/toolchain to follow a skill. Tools and versions are pinned by decision. |
| `npx --yes @expo/agent-cli@latest …` and `npx --yes eas-cli@latest …` (expo-router, expo-native-ui, expo-dev-client, expo-upgrade, eas-app-stores and their references); `bunx xcobra expo eval` (expo-upgrade/references/new-architecture.md:72); `npx react-compiler-healthcheck@latest`, `npm install …@latest`, `@beta` installs, `npx create-react-native-library@latest`, unpinned `npx source-map-explorer`, `expo-atlas`, `bundle-stats`, `bundle-phobia-cli`, `sharp-cli` (react-native-best-practices) | Never run anything at `@latest`, `@next` or `@beta`, and never through `bunx` or an unpinned `npx` download. Use the project's own pinned CLIs: `npx expo …` from `mobile/node_modules`, and EAS CLI only at a version the user pinned, only when the user asks for a build or submission. |
| Installing skills, plugins or MCP servers: `@expo/agent-cli install` "links the agent skills that the package ships"; `agents:setup` installs the Expo plugin and skills (the removed expo-overview); IDE extension installs (react-native-best-practices bundle-library-size.md:77) | Never. Skills are added only through the skills CLI after an audit, at the user's request. |
| Editing CLAUDE.md, AGENTS.md or `.claude/settings*.json` on the skill's own initiative, including "update versioned docs links in AGENTS.md" (expo-upgrade/SKILL.md:79) | Never. Those files change only when the user asks. |
| "Submitting Feedback" sections in every Expo skill: run the `feedback` command, which sends project and environment details to Expo | Never run it. If feedback seems useful, tell the user and let them decide. |
| Writing `.modernize` memos, Makefiles, CI pipelines, `.golangci.yml`, EAS workflow YAML or release pipelines from a template (golang-*, eas-app-stores/references/workflows.md) | Only when the task asks for it. |
| Querying a database through an MCP server to inspect indexes (golang-database) | Never point an agent at a database that may hold patient data. Inspect the schema from migrations. |
| Recommending skills that are not installed (samber-*, cobra, viper, wire, dig, fx, grpc, testify, troubleshooting, documentation, expo-ui, expo-animation, eas-workflows, eas-observe, eas-update-insights, expo-tailwind-setup, upgrading-react-native …) | Ignore. They are not part of this project. |
| Analytics, product telemetry and performance-monitoring SDKs as part of "done": PostHog/Segment (golang-observability), `analytics.track(...)` samples (react-native-best-practices native-measure-tti.md:183-184, js-animations-reanimated.md:117-127), EAS Observe, Sentry, react-native-performance | Forbidden. No analytics SDK in either codebase. Crash reporting only after the user approves it and only with health data scrubbed (heartbp-clinical-safety §7). |

## Expo and React Native

| Skill | Installed rule | Ruling |
|---|---|---|
| expo-native-ui, expo-design-system, expo-router, the removed expo-overview | "Before picking any UI component, check `expo-ui` first", "use `@expo/ui`" (expo-native-ui/SKILL.md:11, references/controls.md:5; expo-design-system:330,357) | @expo/ui is not in the stack. Build controls from React Native primitives styled with heartbp-ui-design tokens. Adding @expo/ui needs the user's approval. |
| expo-native-ui | "CRITICAL: Always try Expo Go first" (SKILL.md:30,56) | The app runs only in EAS development builds. Never write an Expo Go path. |
| expo-native-ui, expo-router | `expo-glass-effect` / Liquid Glass, `BlurView`, transparent sheets and headers (expo-native-ui:24,78, references/visual-effects.md, media.md:7,34; expo-router/SKILL.md:163, references/form-sheet.md, tabs.md:56,97-99) | Banned look (heartbp-ui-design). Opaque surfaces only. `NativeTabs` and the default iOS 26 native header render Liquid Glass, so tabs use expo-router's JavaScript `Tabs` and headers a token-built custom `header`. |
| expo-native-ui | Gradients, including "Frosted Glass" and "Button Gradient" (references/gradients.md) | Banned look. Flat ink and paper. |
| expo-native-ui, expo-design-system | Follow HIG / Material 3 defaults, `Color.ios.*`, `Color.android.dynamic.*`, "don't recolor the Switch" (expo-native-ui:108,125-178, references/controls.md; expo-design-system:67-103) | Colors come only from heartbp-ui-design tokens. No platform or wallpaper-driven colors: status colors must be identical on every device. |
| expo-native-ui, expo-router | SF Symbols over vector icons, hidden tab labels, minimal back button, animated symbols (expo-native-ui:73, references/icons.md:121-161,228; expo-router references/tabs.md:88,274; SKILL.md:221) | One icon family from @expo/vector-icons, always with a visible text label. No animated icons. |
| expo-router | "Add context menus and previews frequently" (SKILL.md:67,122) | No long-press-only affordances. Every action has a visible button. |
| expo-router | "Always remove old route files…" (SKILL.md:28; references/route-structure.md:91) | Restructure routes only when the task asks for it. |
| expo-design-system | Apple type ramp with 12-pt captions, `maxFontSizeMultiplier` allowed for chrome, 4-pt padding on small buttons (SKILL.md:153-168,194,263-266) | heartbp-ui-design type scale (body ≥ 18, labels ≥ 16), touch targets 44 pt / 48 dp, never `maxFontSizeMultiplier` below 2. |
| expo-design-system | "If a system exists it is the source of truth; never introduce a second system" | Agreed. heartbp-ui-design's `Tokens` is that system. |
| expo-project-structure | Layer folders (`components/`, `screens/`, `hooks/`), `src/server` and `+api` routes (SKILL.md:19-47) | Feature-first `src/features/<feature>/{data,domain,ui}` plus `src/core`. No API routes in the app; the Go backend owns the API. Its kebab-case file names and tests next to the file are adopted. |
| expo-data-fetching | "MUST use this skill for ANY networking" (SKILL.md:9); "Queue requests → React Query persistence" for offline (SKILL.md:284,406,455-456, references/offline-and-cancellation.md:26-40) | heartbp-mobile-architecture owns networking. Patient data is written to SQLite first and synced through the outbox. TanStack Query is only for online-only reads and is not persisted. |
| expo-data-fetching | Its own `ApiError` class, catch-and-rethrow wrappers, a hand-rolled retry beside TanStack's, SWR as an alternative (SKILL.md:175-224,392-393) | One `ApiClient` with `ApiFailure` decoded from the API error shape. GET-only retries in the client, write retries only through the sync engine. No SWR. |
| expo-data-fetching, expo-native-ui | `console.log` of input or responses in samples (expo-native-ui references/search.md:13) | Never log user input, responses or health data. |
| expo-dev-client | `eas build … --submit` and `eas credentials` for signing errors (SKILL.md:59,166) | Cloud builds, submissions and credential changes only when the user asks for that exact action. Signing secrets are handled by the owner, never through the agent. |
| eas-app-stores | Store metadata samples with `"medicalOrTreatmentInformation": "NONE"`, UTILITIES category, competitor keywords, emoji promo text (references/app-store-metadata.md:60,77,161,179,200) | Never copy them. HeartBP's store declarations (medical category, health data, Health Connect, exact alarms) are written with the user. |
| expo-upgrade | `install expo@next` (beta), React Compiler "recommended", deleting babel/metro config, `rm -rf node_modules`, `watchman watch-del-all`, `prebuild --clean` (SKILL.md:24,43-45,63,72-87,116) | An SDK upgrade is its own task, asked for by the user. Stable SDKs only. Keep the template's React Compiler setting as it is. Destructive cleanup steps only with the user's go-ahead. Never commit `android/` or `ios/`. |
| expo-upgrade, expo-native-ui | Adding react-native-worklets, Reanimated, keyboard-controller, segmented-control, slider, datetimepicker, picker, expo-haptics as part of a change | Unapproved dependencies. Propose each with license and maintenance first. |
| react-native-best-practices | Whole skill: performance guidance for FPS, TTI, bundle size and memory | Diagnostic reference only, after a measured problem on a release build. Never a reason to refactor working code. |
| react-native-best-practices | `agent-device react-devtools`, `get component` dumps of props and state; `@callstack/inspector` on release builds; exported heap snapshots; uploading the app binary to Emerge Tools (SKILL.md:67-80; references/js-profile-react.md:61-120; js-memory-leaks.md:40,52; bundle-analyze-app.md:133-139) | Never. Props, state, heap snapshots and binaries can contain health data. Profile on a development build with test data, locally. |
| react-native-best-practices | FlashList, Legend List, Jotai, Zustand, Reanimated, react-native-performance, @gorhom/bottom-sheet with Reanimated v3, react-navigation packages, react-native-masked-text, barrel/esbuild tooling, date library swaps (SKILL.md:83-85,122; many references) | Unapproved dependencies. Propose with a measured reason, license and maintenance. Navigation is expo-router only. |
| react-native-best-practices | `useCallback`/`memo` everywhere, `removeClippedSubviews`, uncontrolled inputs as defaults (references/js-lists-flatlist-flashlist.md:188-215; js-concurrent-react.md:184,222; js-uncontrolled-components.md:203-205) | No speculative memoization or tuning. Change only for a measured problem. `removeClippedSubviews` can hide content from screen readers; do not use it on lists users read with TalkBack or VoiceOver. |
| react-native-best-practices | Fixed `ITEM_HEIGHT`/`getItemLayout` rows and fixed sheet heights (references/js-lists-flatlist-flashlist.md:102-139,211; js-bottomsheet.md:221,331) | No fixed heights around text: rows must grow at 200% font scale. |
| react-native-best-practices | Mount animations (`FadeInView`), no reduced-motion handling (references/js-animations-reanimated.md:83-85) | Motion only in response to a user action, zero duration when reduce motion is on. |
| react-native-best-practices | Bare React Native commands (`npx react-native bundle/start/run-ios`), `npx expo prebuild` then editing and committing `android/`, Gradle, ProGuard, Xcode phases, MainApplication/AppDelegate (SKILL.md:92-110; references/bundle-hermes-mmap.md:152, bundle-r8-android.md, native-measure-tti.md:69-150, native-profiling.md:125) | Expo uses Continuous Native Generation. Native changes go through app config, `expo-build-properties` or a config plugin. `android/` and `ios/` are never committed. |
| react-native-best-practices | `SKILL.md:54` "If metrics did not improve, revert and try the next suggested fix" | No autonomous change loops. Report the measurement and ask. |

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
| golang-testing | testify, testify/mock, testify/suite; mocks of a `Database` interface | Stdlib `testing` with table-driven tests and plain comparisons (go-cmp is an open decision). No database mocks. |
| golang-testing | docker-compose via `exec.Command`, `time.Sleep`, raw `schema.sql` | testcontainers-go Postgres module, schema applied by running the goose migrations. |
| golang-testing | goleak in every `TestMain`; `paralleltest` | goleak only in packages that start their own goroutines. Integration tests that share a database do not run in parallel. |
| golang-lint | Bundled `.golangci.yml` enables `revive` with default rules (`exported`, `package-comments`), `godot`, `gofumpt`, `wsl_v5`, `paralleltest` | Do not copy the bundled config. The project config excludes comment-requiring rules, uses `gofmt` and `goimports` as formatters only, and disables `wsl_v5` and `paralleltest`. See heartbp-go-backend. |
| golang-lint | Coding mode launches a background `golangci-lint run --fix` on every edit | Run the lint task and fix by hand. `--fix` only when asked. |
| golang-observability | Spans for every method and query, Prometheus metrics for every endpoint, Pyroscope, OTLP export | Not in the stack. slog with request IDs is the observability layer until the user decides otherwise. |
| golang-modernize | Bump `go` and `toolchain` directives, move tools to `tool` directives, replace chi with ServeMux | Language idioms for the Go version in go.mod are welcome. Version and dependency changes only by decision. Tools live in `backend/tools/go.mod`. |
| golang-popular-libraries | gin/echo/fiber, GORM, sqlx, testify, zap/zerolog, cobra/viper, go-redis, samber/*, wire/dig/fx; calls lib/pq the gold standard; no River | The stack is decided: net/http ServeMux, pgx, sqlc, goose, River, slog. Use this skill only to compare candidates for a need the stack does not cover, then ask the user. |

## frontend-design

| Installed rule | Ruling |
|---|---|
| Web-oriented guidance (CSS, hero sections), "take aesthetic risk" | Its principles apply. heartbp-ui-design translates them to React Native and bounds risk by accessibility for older adults. heartbp-ui-design wins on any detail. |

## Packages

Applies whichever skill, plugin or example suggests the package.

| Package | Ruling |
|---|---|
| react-native-ble-plx | Not chosen. On 2026-11-25 it was a legacy-bridge module with an open iOS crash under the New Architecture (#1278) and an unmerged TurboModule rewrite, and its package.json license (MIT) contradicts its LICENSE file (Apache-2.0). Bluetooth goes through react-native-ble-manager behind the `BloodPressureCuff` adapter. Revisit only if that changes. |
| react-native-health | Not allowed: no New Architecture support, no blood pressure write, no commit since 2024-10. HealthKit goes through @kingstinct/react-native-healthkit. |
| react-native-health-link, expo-health-connect | Not allowed. The first depends on react-native-health and an old Health Connect major; the second is deprecated and merged into react-native-health-connect v4. |
| @testing-library/jest-native | Deprecated. Use React Native Testing Library's built-in matchers. |
| create-expo-app without `--no-agents-md` | When the app is scaffolded, pass `--no-agents-md`. Without it the template writes `AGENTS.md` and `.claude/settings.json`, which only the user may change. |
