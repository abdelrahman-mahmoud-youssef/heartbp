-- Exported with: go run github.com/riverqueue/river/cmd/river@v0.51.2 migrate-get --line main --version 8. Re-export, never edit.
-- +goose Up
-- +goose StatementBegin
-- River main migration 008 [up]
-- No-op. Postgres sequences already prevent automatically generated job IDs
-- from being reused.
SELECT 1;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- River main migration 008 [down]
-- No-op. Postgres sequences already prevent automatically generated job IDs
-- from being reused.
SELECT 1;
-- +goose StatementEnd
