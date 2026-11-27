-- +goose Up
CREATE TABLE patients (
    id uuid PRIMARY KEY,
    phone_e164 text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE otp_challenges (
    id uuid PRIMARY KEY,
    phone_e164 text NOT NULL,
    ip_hash bytea NOT NULL,
    code_hmac bytea,
    expires_at timestamptz,
    attempts integer NOT NULL DEFAULT 0,
    consumed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX otp_challenges_phone_created_idx ON otp_challenges (phone_e164, created_at DESC);
CREATE INDEX otp_challenges_ip_created_idx ON otp_challenges (ip_hash, created_at DESC);

CREATE TABLE token_families (
    id uuid PRIMARY KEY,
    patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz
);
CREATE INDEX token_families_patient_idx ON token_families (patient_id);

CREATE TABLE refresh_tokens (
    token_hash bytea PRIMARY KEY,
    family_id uuid NOT NULL REFERENCES token_families (id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);

CREATE TABLE access_tokens (
    token_hash bytea PRIMARY KEY,
    family_id uuid NOT NULL REFERENCES token_families (id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
CREATE INDEX access_tokens_family_idx ON access_tokens (family_id);

-- +goose Down
DROP TABLE access_tokens;
DROP TABLE refresh_tokens;
DROP TABLE token_families;
DROP TABLE otp_challenges;
DROP TABLE patients;
