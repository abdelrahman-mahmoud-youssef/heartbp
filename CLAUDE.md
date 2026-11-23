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

| | mobile/ | backend/ |
|---|---|---|
| Format | `dart format .` | `golangci-lint fmt` (gofmt + goimports; `--diff` to check) |
| Lint | `flutter analyze` | `golangci-lint run` |
| Test | `flutter test` | `go test ./...` |
| Integration | `flutter test integration_test` | `go test -tags=integration ./...` |
| Codegen | `dart run build_runner build -d`, `flutter gen-l10n` | `sqlc generate` |
