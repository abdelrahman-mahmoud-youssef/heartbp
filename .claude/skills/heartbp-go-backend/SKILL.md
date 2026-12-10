---
name: heartbp-go-backend
description: Structure and rules for the HeartBP Go service in backend/ — package layout by domain, thin handlers, services, sqlc repositories, device accounts (no sign-in), the sync API (Postgres is the source of truth for patient data), the API error shape, slog with request IDs, env config, River jobs enqueued in the same transaction, goose migrations, graceful shutdown, Railway deployment and Go testing. Use for any work under backend/ (new endpoint, query, migration, job, config, deploy, Go test). Supersedes golang-design-patterns, golang-dependency-injection, golang-database and golang-testing on structure and stack. Not for the Expo app (heartbp-mobile-architecture). Load heartbp-clinical-safety too when the work touches readings, targets, alerts, emergency, or what may appear in logs.
---

# HeartBP Go backend

Read heartbp-conventions first. This skill covers backend/ only. Versions and infrastructure detail
are in [references/infrastructure.md](references/infrastructure.md).

## Layout

```text
backend/
├── cmd/api/main.go             wiring only: config, pool, migrations, River, server, shutdown
├── internal/
│   ├── health/                 GET /healthz (liveness) and GET /readyz (database ping)
│   ├── auth/  sync/  patients/  readings/  medications/  alerts/  emergency/
│   │   ├── <domain>.go         domain types and errors
│   │   ├── service.go          business logic
│   │   ├── repository.go       wraps the generated queries, maps rows to domain types
│   │   ├── handler.go          HTTP: decode, validate, call service, encode
│   │   ├── jobs.go             River args and workers owned by this domain
│   │   └── *_test.go
│   └── platform/
│       ├── config/             Config struct, Load() from env, validated once
│       ├── db/                 pool, migrations/ (goose), queries/ (sqlc input), dbgen/ (sqlc output),
│       │                       dbtest/ (testcontainers Postgres for integration tests)
│       ├── httpx/              middleware, API error shape, JSON helper, server timeouts
│       ├── jobs/               River client construction and worker registration
│       └── logging/            slog JSON logger, request ID in the context
├── tools/go.mod                dev tool pins only (see heartbp-conventions, Dev tooling)
├── Taskfile.yml
├── compose.yaml                local Postgres, credentials from the gitignored .env
├── sqlc.yaml
├── .golangci.yml
└── go.mod                      app dependencies only
```

- One binary, `cmd/api`, runs the HTTP server and the River workers. Add a second binary only when a
  measured load problem needs it.
- Domain packages import `platform`, never each other's internals. When `alerts` needs a reading, it
  receives a `readings.Reading` value or calls a `readings.Service` method passed in its constructor.
- No `pkg/`, no `utils/`, no `common/`, no `models/` package.

## Handler → service → repository

Handlers are thin and return an error. A single adapter writes the error shape, so no handler formats
errors itself.

```go
func (h *Handler) create(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.Decode[createReadingRequest](r)
	if err != nil {
		return err
	}
	reading, err := h.service.Record(r.Context(), httpx.PatientID(r), in.toNew())
	if err != nil {
		return err
	}
	return httpx.JSON(w, http.StatusCreated, toResponse(reading))
}
```

Bad: a handler that opens a transaction, runs SQL, evaluates thresholds and enqueues jobs. That logic
belongs in `service.go`.

- Routes use the standard `http.ServeMux` patterns: `mux.Handle("POST /v1/readings", h.adapt(h.create))`,
  `r.PathValue("id")`. Do not add chi unless a concrete need appears.
- `httpx.Decode` reads the body with `encoding/json/v2` and `json.RejectUnknownMembers(true)`. The v2
  defaults also reject duplicate keys and invalid UTF-8. The v1 `encoding/json` keeps its lenient
  behaviour even in Go 1.27, so do not use it for request bodies.
- Request structs validate themselves once in `httpx.Decode` (a `Validate() error` method). Services
  trust their inputs. No re-checking of the same fields further down.
- `context.Context` is the first parameter of every function that does I/O and is passed through
  unchanged. No `context.Background()` outside `main` and tests.

## Repositories

sqlc generates `dbgen`. Each domain's `repository.go` holds a `*dbgen.Queries`, exposes methods named
after the domain operation, and returns domain types. Services never see `dbgen`.

```go
func (r *Repository) WithTx(tx pgx.Tx) *Repository {
	return &Repository{q: r.q.WithTx(tx)}
}

func (r *Repository) InsertReading(ctx context.Context, n NewReading) (Reading, error) {
	row, err := r.q.InsertReading(ctx, dbgen.InsertReadingParams{
		PatientID: n.PatientID, SystolicMmhg: n.SystolicMmhg, DiastolicMmhg: n.DiastolicMmhg,
		PulseBpm: n.PulseBpm, MeasuredAt: n.MeasuredAt, Source: string(n.Source),
	})
	if err != nil {
		return Reading{}, fmt.Errorf("insert reading: %w", err)
	}
	return fromRow(row), nil
}
```

- Transactions live in the service: `pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error { repo := s.repo.WithTx(tx); … })`.
- IDs are `uuid.UUID` from the Go 1.27 standard library `uuid` package, never github.com/google/uuid.
  Database keys are created with `uuid.NewV7()`. sqlc `overrides` map `uuid` to `uuid.UUID` and
  `timestamptz` to `time.Time` (see the reference). pgx v5.13 reads and writes the standard
  `uuid.UUID` with no custom codec; the reference records how this was verified and its one limit.
- `pgx.ErrNoRows` becomes the domain's `ErrNotFound` in the repository, nowhere else.
- No repository interface unless a second implementation exists. Services take `*Repository`.

## Errors across the API boundary

Every non-2xx response has one shape:

```json
{"error": {"code": "reading_implausible", "message": "systolic must be greater than diastolic",
           "fields": {"systolic_mmhg": "not_above_diastolic"}, "request_id": "0193…"}}
```

- `code` is a stable snake_case identifier. The app maps it to a localized string. `message` is for
  developers and is never shown to users.
- Domain errors are sentinels or small types in the domain package. `httpx` maps them to status and
  code with `errors.Is` / `errors.As` in one table. Anything unmapped is `500 internal` and logged.
- Wrap with `fmt.Errorf("verb noun: %w", err)`. Wrapped messages carry operation names and IDs, never
  readings or personal data.

## Logging

- `log/slog` with `slog.NewJSONHandler`. A middleware assigns a request ID, stores it in the context
  and returns it in `X-Request-ID`. A small `slog.Handler` wrapper adds `request_id` from the context
  to every record, so call sites use `logger.InfoContext(ctx, …)`.
- Log attributes are IDs, route pattern, status, duration, job kind and attempt. Never readings,
  symptoms, medication names, notes, names, phone numbers, locations or request bodies. For a
  `*pgconn.PgError` log only `Code` and `ConstraintName`.

## Config

`config.Load()` reads the environment once in `main`, returns a typed `Config` or an error listing every
missing or invalid variable, and the process exits. Nothing else calls `os.Getenv`. Required:
`PORT`, `DATABASE_URL`, `AUTH_HMAC_KEY` (hex, at least 32 bytes). `CORS_ALLOWED_ORIGINS` (optional) lists
the web version's exact origins; `httpx.CORS` wraps the whole handler, answers preflights itself (the
ServeMux would answer `OPTIONS` with 405), allows `GET, POST, DELETE` with `Authorization`,
`Content-Type` and `Accept-Language`, sends `Vary: Origin` and never allows credentials. Unset turns CORS
off; a wildcard or an origin with a path fails at startup.

## Jobs (River)

River is the outbox: a job inserted with `InsertTx` in the same transaction as the data change commits
or rolls back with it. That is the problem it solves. Notifications can never fire for data that was
not saved, and no event is lost after a commit.

The API enforces only the reject tier of reading plausibility from heartbp-clinical-safety. A value in
the confirm tier was already confirmed by the patient and is accepted.

```go
err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
	reading, err := s.repo.WithTx(tx).InsertReading(ctx, n)
	if err != nil {
		return err
	}
	_, err = s.jobs.InsertTx(ctx, tx, alerts.EvaluateReadingArgs{ReadingID: reading.ID}, nil)
	return err
})
```

- Threshold checks, reminder escalation and the emergency fan-out are River jobs. A bare `go func()`
  for background work is not allowed.
- Job args carry IDs only. The worker loads current data in its own transaction.
- Workers are idempotent: running twice must not alert twice. A worker that notifies anyone checks for
  its audit record first and writes it in the same transaction as the send bookkeeping. `UniqueOpts`
  only prevents duplicate inserts. It does not stop a job from running twice after a retry.
- Emergency fan-out jobs go on their own queue so a backlog of reminders cannot delay them, and set an
  explicit `MaxAttempts` with a short `NextRetry`, so a stale emergency message is never sent late.

## Patient data and sync

Postgres is the source of truth for all patient data, tied to the patient's account (heartbp-conventions,
Data architecture). The phone holds an encrypted copy and syncs it through two endpoints.

- Every patient table has `patient_id`, a client-generated UUIDv7 primary key, `version` (incremented
  on every change), `updated_at`, `deleted_at` (soft delete, so tombstones sync) and `change_seq`, set
  from one Postgres sequence on every insert or update. `change_seq` is the pull cursor: it only grows,
  across all tables.
- **Every query is scoped by the patient ID from the access token.** The patient ID never comes from
  the request body or URL. A row whose ID exists for another patient is treated as not found, never
  overwritten.
- `POST /v1/sync/push`: a batch of rows, each with the `base_version` it was edited from (0 for new).
  Idempotent by ID. If the stored `version` equals the base, the row is applied and gets the next
  version. If not, that is a conflict: the stored row wins and is returned in the response. Exception:
  a dose event's status `taken` or `skipped` always beats a stored `pending` or `missed`.
- Dose events are unique on `(patient_id, medication_id, scheduled_local)`. A pushed dose event whose
  pair already exists under another ID is merged into the stored row (status rule above), and the stored
  row is returned so the device adopts its ID.
- `GET /v1/sync/pull?since=<cursor>`: every row of the patient with `change_seq` greater than the
  cursor, tombstones included, ordered by `change_seq`, one page at a time, with the next cursor.
- Validation happens once in the push decoder: required fields, enum values and length limits on free
  text. Dose text is stored exactly as entered.

## Readings, targets and audit (sync)

`bp_readings`, `bp_targets` and `audit_events` sync through the same push and pull as medications
(migration 00012), with the same patient scoping and version rule.
- Readings: `systolic_mmhg`, `diastolic_mmhg`, optional `pulse_bpm`, `measured_at` plus the IANA
  `time_zone` it was taken in (checked with `time.LoadLocation`; the binary embeds `time/tzdata`
  because the runtime image may not ship it), optional `arm`, `position`, `note`, and `source`, which is always `manual` (migration 00015;
  readings are entered by hand only).
  The decoder enforces only the reject tier from `internal/readings`; a confirm-tier value the patient
  chose to keep is accepted.
- Targets: patients push only `set_by = 'patient'`; a stored doctor row is rejected with `doctor_set`
  (heartbp-clinical-safety §1).
- Audit events: insert only; a repeated push returns the stored row (§8).
- Emergency contacts (`emergency_contacts`, migration 00013): `name` (1–100 characters) and
  `phone_e164`, which must already be canonical E.164 (checked with `github.com/nyaruka/phonenumbers`).
  The server only stores and syncs them: alerting contacts sends from the patient's phone
  (heartbp-clinical-safety §9), so no job reads them. Names and numbers never reach a log.

## Device account

There is no sign-in. The phone holds a random device secret and the server knows the patient by it
(heartbp-conventions, Device account).

- `POST /v1/auth/device/register` with `{"device_secret", "kind"?}` (43 characters of base64url, 32
  bytes; `kind` is `ios`, `android` or `web`, optional because older builds send none): creates the
  patient and its first device, or returns the existing one for the same secret, so it is idempotent
  per secret.
  200 with the session shape `{patient_id, access_token, access_expires_at, refresh_token,
  refresh_expires_at}`.
- `POST /v1/auth/device/session` with `{"patient_id", "device_secret"}`: a fresh token pair. An unknown
  account and a wrong secret both get 401 `device_unknown`; the keyed hashes are compared in constant
  time. The phone calls it only when its refresh token is expired or revoked, which keeps an account
  alive after months away.
- A patient has one or more devices (decided 2026-12-03). The server stores only HMAC-SHA256 of each
  device's secret under `AUTH_HMAC_KEY`, in `devices (id, patient_id, secret_hash UNIQUE, kind,
  created_at, last_used_at)`; register, session and refresh update `last_used_at`. Every token family
  belongs to a device (`token_families.device_id`, `ON DELETE CASCADE`), and the access token carries
  it, so a device can be told apart from the others. Migration `00016_linked_devices.sql` moved the hash
  from `patients` (one device row per account that had one) and added `link_codes`.
- Link codes: `POST /v1/link-codes` (authenticated) returns `{code, expires_at, expires_in_seconds}`,
  8 characters of Crockford base32, valid 10 minutes; a new code replaces the account's unused one.
  `POST /v1/auth/link` with `{"code", "device_secret", "kind"?}` (input upper-cased, spaces and hyphens
  dropped, I and L read as 1, O as 0) adds a device to that account and returns the session shape. The
  code is stored only as two keyed hashes: its first four characters find the row, the whole code must
  match. A wrong guess at a found code counts against it and commits on its own; the fifth wrong guess
  deletes it (`LinkCodeMaxAttempts`). Wrong, expired, used and locked codes all get 401
  `link_code_invalid`. The code row is locked for the check, so two devices racing on one code link
  once. Link is limited per IP like register (`AUTH_LINK_IP_MAX_REQUESTS`).
- `GET /v1/devices` lists the account's devices with `current` for the caller. `DELETE /v1/devices/{id}`
  removes another device, and the cascade ends its tokens at once; a device removing itself gets 409
  `current_device`, another patient's device 404. A removed phone keeps its local copy and shows the
  unreachable-account error. Deleting the account removes every device and link code.
- Rate limits: per client IP (an IPv6 client counts by its /64; client address in the reference), kept
  in `auth_attempts (kind, ip_hash, created_at)` so they survive restarts. Register and session are
  counted separately, 200 an hour each by default (`AUTH_REGISTER_IP_MAX_REQUESTS`,
  `AUTH_SESSION_IP_MAX_REQUESTS`, 1–100000, validated at startup). Each attempt, a wrong secret
  included, commits in its own transaction under one advisory lock that waits at most 2 seconds;
  then the request gets 429 `rate_limited` with `Retry-After`, so a burst cannot hold every pooled
  connection.
- Refresh tokens are stored hashed. Each refresh rotates the token. Reusing an already-rotated refresh
  token revokes the whole token family, except inside the refresh grace window (decided 2026-11-27):
  a token rotated within the last 60 seconds that is presented again returns the same successor pair,
  so a client that lost the response keeps its session. The successor pair is derived with an HMAC from
  the presented token and a random seed stored on the used token row, so it can be returned again
  without storing tokens in plain text, and the key plus one old token cannot compute the chain. The
  daily purge clears seeds once the window has passed. A retry is refused (without revoking) once the
  successor has itself been rotated. Outside the window, reuse still revokes the family.
- Retention: the daily River periodic job `auth.purge_sign_in_records` (`RunOnStart`, because River
  keeps the schedule in memory and restarts it with each deploy) deletes `auth_attempts` older than the
  IP window, expired link codes, and successor seeds once the grace window has passed. It is the only
  River job.
- `POST /v1/auth/refresh`, `POST /v1/auth/logout`, and `DELETE /v1/me`, which deletes the patient; the
  delete cascades to the tokens and all patient data. In-app account deletion is required.
- Access tokens live 15 minutes, refresh tokens 30 days. `config.AuthLimits` holds `IPWindow`,
  `RegisterIPMaxRequests`, `SessionIPMaxRequests`, `LinkIPMaxRequests`, `LinkCodeLifetime`,
  `LinkCodeMaxAttempts`, `AccessTokenLifetime`, `RefreshTokenLifetime` and `RefreshReuseGrace`, with
  defaults.
- Logs never contain device secrets, link codes or tokens. Only IDs.

## Assistant tools and MCP (added 2026-12-10)

- `internal/assistant`: read-only tools over the caller's synced data (latest reading, summary for 7, 30
  or 90 days, classify a value, targets, medications with dose counts, insights). The patient comes only
  from `auth.PatientID(ctx)`; every query filters `patient_id` and `deleted_at IS NULL`. Judgments come
  from `alerts` rules. Insights and the summary are ports of the mobile TypeScript; both suites run
  `testdata/parity_cases.json`. `default_categories.json` is embedded as a copy of the mobile file (Railway
  builds `backend/` alone) and a test fails if they differ. Pending doses count as missed after the data
  file's `doses.missed_after_minutes`, the same rule as the app.
- OAuth 2.1 authorization server in `internal/auth` (`oauth.go`, `oauth_handler.go`, `cimd.go`), for MCP
  clients: RFC 8414 metadata, client ID metadata documents (fetched https-only, public addresses only after
  DNS, no redirects, 64 KB, cached an hour) and dynamic registration, PKCE S256 required, exact redirect
  matching (loopback any port), `iss` on every redirect, `resource` checked. `/oauth/authorize` stores the
  request and sends the browser to the web app's `/connect`, where the patient enters a link code; approval
  adds a device of kind `mcp` named after the client (migration 00017) and issues a one-time code.
  Token families carry an `audience` (`app` or `mcp`): `Require` and `/v1/auth/refresh` accept only `app`,
  `/mcp` and `/oauth/token` only `mcp`. Reusing a code revokes what it issued. Removing the device revokes
  its tokens. Limits: `AUTH_OAUTH_IP_MAX_REQUESTS` (the token endpoint counts per IP and client),
  `MCP_ACCOUNT_MAX_REQUESTS` per account at `/mcp`.
- `internal/mcpserver`: the official Go SDK (`github.com/modelcontextprotocol/go-sdk`), stateless
  Streamable HTTP at `/mcp`, `auth.RequireBearerToken` (401 with `resource_metadata`), cross-origin
  protection, protected resource metadata at `/.well-known/oauth-protected-resource[/mcp]`. Every tool is
  read-only and returns the disclaimer text from `disclaimer.json`, a tested copy of the app's
  `clinical.about.disclaimer`.
- Served only when `PUBLIC_API_URL` and `PUBLIC_WEB_URL` are both set (origins, no path).

## Design patterns in this service

| Pattern | Where | Problem it solves |
|---|---|---|
| Repository | `<domain>/repository.go` | Keeps sqlc row types and SQL errors out of services and handlers. |
| Constructor injection | `NewService(repo, jobs, clock)` wired in `main` | Every dependency is visible and replaceable in tests without globals. |
| Strategy | `alerts` evaluation rules, one type per rule implementing `Evaluate(Reading, Targets) (Finding, bool)` | Several independent rules exist from day one (systolic target, diastolic target, pulse target, severe-range recheck), each enabled per patient and tested against the shared case table. |
| Outbox via River `InsertTx` | services that trigger notifications | Notification and data change commit atomically. |

Anything else needs a named problem first.

## Graceful shutdown

`signal.NotifyContext(ctx, os.Interrupt, syscall.SIGTERM)`. On cancel, create one shutdown context with
a single deadline (25 s), then `server.Shutdown(shutdownCtx)`, then `riverClient.Stop(shutdownCtx)`,
then `pool.Close()`. Railway sends SIGTERM, then SIGKILL after `RAILWAY_DEPLOYMENT_DRAINING_SECONDS`.
That defaults to 0, so set it above the deadline (see the reference file).

## Railway deployment

- Never add `railway.json` or `railway.toml`. Railway stops reading them on 2026-12-01.
- Build settings are Railpack environment variables: `RAILPACK_GO_BIN=api`, and `RAILPACK_GO_VERSION`
  only to override go.mod. A `railpack.json` in `backend/` only if those are ever not enough.
- Project `heartbp`, environment `staging`, is defined in `.railway/railway.ts` (Railway's
  Infrastructure as Code, adopted 2026-11-28): the Postgres and `api` services, root directory, builder,
  healthcheck, region, draining and every non-secret variable. Change it there and run
  `railway config plan`, then `railway config apply`; never in the dashboard. What the file cannot
  hold, and the CLI pin it needs, are in the reference.

Settings, values and sources are in [references/infrastructure.md](references/infrastructure.md).

## Testing

- Unit tests are table-driven with `t.Run(tc.name, …)`. Compare with plain equality, `slices.Equal`
  and `maps.Equal`, or `reflect.DeepEqual` for nested structs. go-cmp is an open decision
  (heartbp-conventions).
- Repository and service integration tests run against real Postgres from testcontainers-go with the
  goose migrations applied. Files carry `//go:build integration`. No database mocks, no sqlmock.
- Evaluation rules are tested against the shared case table described in heartbp-clinical-safety.
- Handler tests use `httptest` and assert the error shape for every mapped error.

## Commands (from backend/)

Prefix each with `go tool -modfile=tools/go.mod task`.

```text
tools:lint         download and verify the pinned golangci-lint into .tools/ (once per clone)
fmt / fmt:check    gofmt + goimports through golangci-lint; fmt:check fails on any diff
lint               golangci-lint run
test               unit tests, no Docker; add -- -race where cgo is available
test:integration   all tests, starts Postgres with testcontainers (needs Docker)
sqlc               regenerate dbgen after editing queries/ or migrations/
migrate:up/down    goose against DATABASE_URL from .env
db:up              start the compose Postgres
run                run the API with .env
```

`-race` needs cgo. On Windows without a C compiler, run the race suite in a `golang:1.27.4` Linux
container with the Docker socket mounted and `TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal`.

River's `Start` fails with no workers registered; the purge worker keeps it running. `main` starts
River before serving and stops it after the HTTP server in the shutdown order.
