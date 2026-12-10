# Backend infrastructure reference

Checked against official docs and the Go module proxy on 2026-11-21. Re-check a version before
pinning it. Never bump one as a side effect of another task.

## Versions at time of writing

| Module | Version | Source |
|---|---|---|
| Go | 1.27.x (`go 1.27` in go.mod) | go.dev/doc/devel/release |
| github.com/jackc/pgx/v5 | v5.13.0 | proxy.golang.org |
| sqlc (tool) | v1.31.1 | docs.sqlc.dev |
| github.com/pressly/goose/v3 | v3.30.1 | proxy.golang.org |
| github.com/riverqueue/river, riverdriver/riverpgxv5, cmd/river | v0.51.2 | proxy.golang.org |
| golangci-lint | v2.15.0 | golangci-lint.run |
| github.com/testcontainers/testcontainers-go/modules/postgres | v0.45.0 | proxy.golang.org |

Go 1.27 ships `encoding/json/v2`. The v1 `encoding/json` now runs on the v2 implementation but keeps its
v1 behaviour. Only v2's own API rejects duplicate keys and invalid UTF-8 by default. Request decoding
therefore uses `jsonv2.UnmarshalRead(r.Body, &dst, jsonv2.RejectUnknownMembers(true))`.

## sqlc

`backend/sqlc.yaml`:

```yaml
version: "2"
sql:
  - engine: "postgresql"
    schema: "internal/platform/db/migrations"
    queries: "internal/platform/db/queries"
    gen:
      go:
        package: "dbgen"
        out: "internal/platform/db/dbgen"
        sql_package: "pgx/v5"
        emit_empty_slices: true
        overrides:
          - db_type: "uuid"
            go_type: {import: "uuid", type: "UUID"}
          - db_type: "uuid"
            nullable: true
            go_type: {import: "uuid", type: "UUID", pointer: true}
          - db_type: "timestamptz"
            go_type: "time.Time"
          - db_type: "timestamptz"
            nullable: true
            go_type: {import: "time", type: "Time", pointer: true}
```

A `db_type` override applies to nullable or non-nullable columns, not both, so each type needs two
entries. `uuid` is the Go 1.27 standard library package. These overrides were checked with sqlc
v1.31.1: `uuid` → `uuid.UUID`, nullable `uuid` → `*uuid.UUID`, `uuid[]` → `[]uuid.UUID`, and the
generated code builds.

### Standard library `uuid.UUID` with pgx v5.13

No codec and no type registration is needed in pgx's default query mode. `uuid.UUID` is `[16]byte`, and
pgx converts a named array type to its underlying `[16]byte`, which its UUID codec reads and writes in
binary. `TestStdlibUUIDRoundTrip` in `platform/db` (integration) proves it against Postgres: parameters,
scans into `uuid.UUID`, NULL into `*uuid.UUID`, `[]uuid.UUID` arrays, and `id::text == u.String()`.

One limit: with `pgx.QueryExecModeSimpleProtocol` (for example behind PgBouncer in transaction mode),
scalars still work but a `[]uuid.UUID` parameter fails with "cannot find encode plan", because the
simple protocol sends no parameter types. If that mode is ever used, register the array type in
`pgxpool.Config.AfterConnect` with `conn.TypeMap().RegisterDefaultPgType([]uuid.UUID{}, "_uuid")`.
Not needed today.

- sqlc reads goose files and ignores the Down sections. It reads files in lexicographic order, so create
  migrations with sequential numbering. Flags go before the command:
  `goose -s -dir internal/platform/db/migrations create add_readings sql`.
- One query file per domain: `queries/readings.sql`, `queries/alerts.sql` and so on.
- Annotations: `-- name: InsertReading :one`, `:many`, `:exec`, `:execrows`, `:copyfrom`.
- Generated code has `func (q *Queries) WithTx(tx pgx.Tx) *Queries`. Its `DBTX` accepts a pool or a tx.
- JSON tags are not emitted. Generated rows never reach the HTTP layer.

## goose

Migrations are embedded and applied at startup before River and the HTTP server start. A Postgres
session lock makes this safe when two instances boot at once.

```go
//go:embed migrations/*.sql
var migrationsFS embed.FS

func Migrate(ctx context.Context, pool *pgxpool.Pool) error {
	fsys, err := fs.Sub(migrationsFS, "migrations")
	if err != nil {
		return err
	}
	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return err
	}
	db := stdlib.OpenDBFromPool(pool)
	defer db.Close()
	provider, err := goose.NewProvider(goose.DialectPostgres, db, fsys, goose.WithSessionLocker(locker))
	if err != nil {
		return err
	}
	_, err = provider.Up(ctx)
	return err
}
```

- Every file starts with `-- +goose Up`. Write `-- +goose Down` when the change is reversible.
- `CREATE INDEX CONCURRENTLY` needs `-- +goose NO TRANSACTION` in its own file.
- Migrations are append-only once merged. Fix forward with a new file.

## River

**Schema.** River's tables are managed as goose files, exported with the River CLI pinned to the same
version as the River module in go.mod:

```text
go run github.com/riverqueue/river/cmd/river@v0.51.2 migrate-get --line main --version 2 --up   > 00002_river_v2.sql
```

Version 1 (River's own migration tracking table) is not needed under goose. River's docs require each
River version to be applied in its own transaction, so each version is its own goose file with the Up
SQL under `-- +goose Up` and the `--down` output under `-- +goose Down`. When a River upgrade ships a new
migration version, add a new file the same way.

**Client.** Built in `platform/jobs` from the shared pool:

```go
workers := river.NewWorkers()
alerts.RegisterWorkers(workers, alertsService)
emergency.RegisterWorkers(workers, emergencyService)
client, err := river.NewClient(riverpgxv5.New(pool), &river.Config{
	Queues: map[string]river.QueueConfig{
		river.QueueDefault: {MaxWorkers: 20},
		"emergency":        {MaxWorkers: 20},
	},
	Workers: workers,
})
```

- Worker: args type with `Kind() string`, worker struct embeds `river.WorkerDefaults[T]` and
  implements `Work(ctx context.Context, job *river.Job[T]) error`.
- Enqueue inside the data transaction: `client.InsertTx(ctx, tx, args, &river.InsertOpts{Queue: "emergency"})`.
- Deduplicate with `InsertOpts{UniqueOpts: river.UniqueOpts{ByArgs: true, ByPeriod: …}}`.
- Retry later without burning an attempt: `return river.JobSnooze(d)`.
- Default retry is 25 attempts with attempt⁴ backoff. Emergency jobs are inserted with an explicit
  `InsertOpts.MaxAttempts`, and the worker sets a short `NextRetry`. The worker also stops (returns
  without sending) once the emergency is older than the allowed send window. A late emergency message
  is worse than a failed one, and the app has its own SMS fallback. The attempt count and send window
  are product decisions, so ask the user and record the values in `config`.
- Recurring work: `river.NewPeriodicJob(river.PeriodicInterval(d), constructor, &river.PeriodicJobOpts{RunOnStart: true})`.
  Only the elected leader inserts periodic jobs, so running two instances is safe.
- Shutdown: `client.Stop(ctx)` after the HTTP server has stopped accepting requests.

## golangci-lint (v2)

`backend/.golangci.yml`:

```yaml
version: "2"
run:
  build-tags: [integration]
linters:
  default: standard
  enable: [bodyclose, errorlint, gosec, noctx, sloglint, misspell, nilerr, contextcheck, nolintlint]
  settings:
    nolintlint:
      require-explanation: true
      require-specific: true
  exclusions:
    presets: [comments, std-error-handling]
formatters:
  enable: [gofmt, goimports]
```

- The `comments` preset turns off the doc-comment checks from revive and staticcheck. Do not enable
  `godot`, `godox`, `godoclint`, `wsl_v5`, `gofumpt` or `paralleltest`.
- `golangci-lint fmt` applies the two formatters. `golangci-lint run` lints.
- Suppress only a confirmed false positive: `//nolint:<linter> // <one-line reason>`. nolintlint
  enforces both parts.

## Railway

| Setting | Value | Why |
|---|---|---|
| Root Directory | `/backend` | Monorepo. Railway builds only this directory. |
| `RAILPACK_GO_BIN` | `api` | Railpack builds the named command under `cmd/`. |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` | Private network URL of the Postgres service. Never use `DATABASE_PUBLIC_URL` from the service. |
| `AUTH_HMAC_KEY` | at least 32 random bytes, hex | Keys the stored device secret hashes, the IP hashes behind the rate limits, and the derivation of successor refresh tokens. Rotating it makes every stored device secret hash unmatchable, so each phone gets `device_unknown` once its refresh token lapses; it also restarts the rate-limit windows and ends the 60-second refresh grace for tokens rotated just before. |
| Healthcheck path | `/readyz` | Returns 200 once migrations ran and the pool pings. Used only during deploy. `/healthz` is liveness only. |
| `CORS_ALLOWED_ORIGINS` | unset (CORS off) | Comma-separated exact origins of the web version, for example the staging web service's URL. No wildcard, no path. |
| `AUTH_REGISTER_IP_MAX_REQUESTS`, `AUTH_SESSION_IP_MAX_REQUESTS`, `AUTH_LINK_IP_MAX_REQUESTS` | unset (200 each) | Optional. Register, session and link requests per client IP per hour; a whole number from 1 to 100000, checked at startup. Set only for a test, then removed. `railway variable delete` does not redeploy: run `railway redeploy` afterwards, or the running deployment keeps the old value. |
| `RAILWAY_DEPLOYMENT_DRAINING_SECONDS` | `30` | Defaults to 0, which means SIGKILL right after SIGTERM. Must exceed the 25 s shutdown deadline in `main`. |

- Listen on `":" + cfg.Port`. `PORT` is injected by Railway. That form binds all interfaces, IPv4 and
  IPv6. Railway's private network is dual-stack for environments created after 2025-10-16 and IPv6-only
  for older ones.
- Private networking is not available during the build. Nothing in the build may reach the database.
- Client address for the per-IP limit (decided 2026-11-28): Railway's edge sets `X-Real-IP`
  (docs.railway.com/networking/public-networking/specs-and-limits). Config trusts that header only when
  Railway's own `RAILWAY_ENVIRONMENT_ID` is set, `httpx.ClientIP` accepts it only as one header line
  holding one IP address, and `X-Forwarded-For` is never read. Anything else, and every run off Railway,
  uses the socket address.
- Railpack takes the Go version from go.mod and builds with `CGO_ENABLED=0`. Do not add cgo dependencies.
- Never add `railway.json` or `railway.toml`. Railway deprecated Config as Code and stops reading those
  files on 2026-12-01 (hard cutoff). Its replacement is Infrastructure as Code in `.railway/railway.ts`.
- Build settings go through Railpack environment variables on the service: `RAILPACK_GO_BIN` (the
  command under `cmd/`), and `RAILPACK_GO_VERSION` only to override the go.mod version. If that is ever
  not enough, use a `railpack.json` in `/backend`, Railpack's own config file.
- Infrastructure as Code (adopted 2026-11-28). `.railway/railway.ts` defines project `heartbp`,
  environments `staging` and `production` (the file refuses any other; each has its own Postgres), region `europe-west4-drams3a`
  (EU West, Amsterdam), Postgres (`postgres-ssl:18`; Railway attaches its volume at
  `/var/lib/postgresql/data`) and the `api` service: source GitHub
  `abdelrahman-mahmoud-youssef/heartbp` (private), branch `main`, root `/backend`, builder `RAILPACK`, healthcheck
  `/readyz`, `drainingSeconds: 30`, and the variables in the table above. `DATABASE_URL` is the
  reference `${{Postgres.DATABASE_URL}}`, which uses `RAILWAY_PRIVATE_DOMAIN`.
  - The SDK is `railway` 3.17.0, pinned in `.railway/package.json` (`npm ci` in `.railway/`). It needs
    Railway CLI 5.42.1 or newer and checks the version by running `railway --version` from `PATH`, so
    run the pinned CLI (`npx @railway/cli@5.74.0`, never a global upgrade) with its binary first on
    `PATH`. Commands: `railway config plan`, then `railway config apply --yes`, from the repo root
    with the staging environment linked.
  - Not in the file: `AUTH_HMAC_KEY` is `preserve()`, so its value is set once with
    `railway variable set AUTH_HMAC_KEY --stdin` from a generator and never appears in the repo or in
    output. The generated `*.up.railway.app` domain comes from `railway domain` (the file leaves
    networking unmanaged, so an apply never removes it). `PORT` is injected by Railway. The project and
    the environment were created with `railway init` and `railway environment new`; `railway init` also
    made an empty `production` environment.
  - Production (created 2026-12-10 through the same file, `railway config apply --environment
    production`): its `AUTH_HMAC_KEY` was generated and piped in with `--stdin`; its domains were
    generated with `railway domain` (api `api-production-1087261c.up.railway.app`, web
    `web-production-3c76ce35.up.railway.app`) and stay unmanaged by the file, which instead points
    production CORS at `${{web.RAILWAY_PUBLIC_DOMAIN}}`. The EAS `production` environment's
    `HEARTBP_API_BASE_URL` is the production API.
  - Deploy: a push to `main` on GitHub deploys staging (connected 2026-11-28) when it changes a file
    under `backend/`: `watchPatterns: ['/backend/**']` (gitignore-style, matched from the repository
    root even with a root directory; docs.railway.com/builds/build-configuration). `railway up --service api --ci` from
    `backend/` still works for a one-off deploy of local changes.
  - With the GitHub source, `railway config plan` shows no drift. While the service had no source it
    kept showing `source.type ("github" → "empty")`.

Sources: docs.railway.com (deployments/healthchecks, guides/monorepo, networking/private-networking,
guides/postgresql, deployments/deployment-teardown, config-as-code, config-as-code/reference,
infrastructure-as-code, builds/railpack), railpack.com (languages/golang, config/file),
riverqueue.com/docs (migrations, insert-only-clients, periodic-jobs, unique-jobs, job-retries,
graceful-shutdown), docs.sqlc.dev (config, query-annotations, howto/ddl),
pressly.github.io/goose/documentation, pkg.go.dev for pgx/v5, goose/v3 and goose/v3/lock,
golangci-lint.run/docs.
