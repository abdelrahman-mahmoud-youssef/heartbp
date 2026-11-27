-- +goose Up
CREATE INDEX otp_challenges_created_idx ON otp_challenges (created_at);
ALTER TABLE refresh_tokens ADD COLUMN successor_seed bytea;

-- +goose Down
ALTER TABLE refresh_tokens DROP COLUMN successor_seed;
DROP INDEX otp_challenges_created_idx;
