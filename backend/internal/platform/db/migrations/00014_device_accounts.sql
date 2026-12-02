-- +goose Up
DROP TABLE otp_challenges;
DELETE FROM river_job WHERE kind = 'auth.send_code';
ALTER TABLE patients DROP COLUMN phone_e164;
ALTER TABLE patients ADD COLUMN device_secret_hash bytea UNIQUE;

CREATE TABLE auth_attempts (
    kind text NOT NULL,
    ip_hash bytea NOT NULL,
    created_at timestamptz NOT NULL
);
CREATE INDEX auth_attempts_kind_ip_created_idx ON auth_attempts (kind, ip_hash, created_at);
CREATE INDEX auth_attempts_created_idx ON auth_attempts (created_at);

-- +goose Down
DROP TABLE auth_attempts;
ALTER TABLE patients DROP COLUMN device_secret_hash;
ALTER TABLE patients ADD COLUMN phone_e164 text UNIQUE;

CREATE TABLE otp_challenges (
    id uuid PRIMARY KEY,
    phone_e164 text,
    phone_hash bytea NOT NULL,
    ip_hash bytea NOT NULL,
    code_hmac bytea,
    expires_at timestamptz,
    attempts integer NOT NULL DEFAULT 0,
    consumed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX otp_challenges_ip_created_idx ON otp_challenges (ip_hash, created_at DESC);
CREATE INDEX otp_challenges_phone_hash_created_idx ON otp_challenges (phone_hash, created_at DESC);
CREATE INDEX otp_challenges_created_idx ON otp_challenges (created_at);
