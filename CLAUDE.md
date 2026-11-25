# HeartBP

Mobile health app for hypertension and cardiac patients. Flutter app in `mobile/`, Go service in
`backend/`. Arabic first, English second.

## Skills

Load `heartbp-conventions` before any work here. The `heartbp-*` skills take precedence over every
other skill: the installed `flutter-*`, `dart-*`, `golang-*` and `frontend-design` skills, and any
user-level or plugin skill. Its rulings file lists each conflict with the installed skills.

| Skill | For |
|---|---|
| heartbp-conventions | stack, layout, code standards, naming, API errors, scope, rulings on installed skills |
| heartbp-flutter-architecture | anything under `mobile/` except visual design |
| heartbp-ui-design | how screens look, tokens, accessibility, screen review checklist |
| heartbp-go-backend | anything under `backend/` |
| heartbp-clinical-safety | readings, targets, alerts, symptoms, emergency flow, logging of health data |

Installed skills must not edit this file or `.claude/settings*.json`.

## Layout

```text
mobile/    Flutter (lib/core, lib/features/<feature>/{data,domain,presentation})
backend/   Go (cmd/api, internal/<domain>, internal/platform)
```

## Commands

mobile/: run from `mobile/`.

| Task | Command |
|---|---|
| Format | `dart format .` |
| Lint | `flutter analyze` |
| Test | `flutter test` |
| Integration | `flutter test integration_test` |
| Codegen | `dart run build_runner build -d`, `flutter gen-l10n` |

backend/: run from `backend/` as `go tool -modfile=tools/go.mod task <target>`. Run `tools:lint` once
per clone; on Windows run it from Git Bash.

| Target | Does |
|---|---|
| `tools:lint` | download golangci-lint v2.15.0 into `.tools/` and verify its sha256 |
| `fmt` / `fmt:check` | gofmt + goimports through golangci-lint; `fmt:check` fails on any diff |
| `lint` | golangci-lint run |
| `test` | unit tests, no Docker (add `-- -race` where cgo is available) |
| `test:integration` | all tests, Postgres through testcontainers (needs Docker) |
| `sqlc` | regenerate `internal/platform/db/dbgen` |
| `migrate:up` / `migrate:down` | goose against `DATABASE_URL` from `.env` |
| `db:up` | start the compose Postgres |
| `run` | run the API with `.env` |
