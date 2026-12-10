-- +goose Up
ALTER TABLE devices DROP CONSTRAINT devices_kind_check;
ALTER TABLE devices ADD CONSTRAINT devices_kind_check CHECK (kind IN ('ios', 'android', 'web', 'mcp'));
ALTER TABLE devices ALTER COLUMN secret_hash DROP NOT NULL;
ALTER TABLE devices ADD COLUMN name text CONSTRAINT devices_name_ck CHECK (char_length(name) BETWEEN 1 AND 100);
ALTER TABLE devices ADD COLUMN oauth_client_id text;
ALTER TABLE devices ADD CONSTRAINT devices_mcp_ck CHECK (
    CASE WHEN kind = 'mcp' THEN secret_hash IS NULL AND name IS NOT NULL AND oauth_client_id IS NOT NULL
         ELSE secret_hash IS NOT NULL AND oauth_client_id IS NULL END
);

ALTER TABLE token_families ADD COLUMN audience text NOT NULL DEFAULT 'app'
    CONSTRAINT token_families_audience_ck CHECK (audience IN ('app', 'mcp'));

CREATE TABLE oauth_clients (
    client_id text PRIMARY KEY,
    client_name text NOT NULL CONSTRAINT oauth_clients_name_ck CHECK (char_length(client_name) BETWEEN 1 AND 100),
    redirect_uris text[] NOT NULL CONSTRAINT oauth_clients_redirects_ck CHECK (cardinality(redirect_uris) BETWEEN 1 AND 10),
    created_at timestamptz NOT NULL
);
CREATE INDEX oauth_clients_created_idx ON oauth_clients (created_at);

CREATE TABLE oauth_requests (
    handle_hash bytea PRIMARY KEY,
    client_id text NOT NULL,
    client_name text NOT NULL,
    redirect_uri text NOT NULL,
    code_challenge text NOT NULL,
    state text,
    scope text NOT NULL,
    expires_at timestamptz NOT NULL
);
CREATE INDEX oauth_requests_expires_idx ON oauth_requests (expires_at);

CREATE TABLE oauth_codes (
    code_hash bytea PRIMARY KEY,
    patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
    device_id uuid NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
    client_id text NOT NULL,
    redirect_uri text NOT NULL,
    code_challenge text NOT NULL,
    scope text NOT NULL,
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    family_id uuid REFERENCES token_families (id) ON DELETE CASCADE
);
CREATE INDEX oauth_codes_expires_idx ON oauth_codes (expires_at);

-- +goose Down
DROP TABLE oauth_codes;
DROP TABLE oauth_requests;
DROP TABLE oauth_clients;
ALTER TABLE token_families DROP COLUMN audience;
DELETE FROM devices WHERE kind = 'mcp';
ALTER TABLE devices DROP CONSTRAINT devices_mcp_ck;
ALTER TABLE devices DROP COLUMN oauth_client_id;
ALTER TABLE devices DROP COLUMN name;
ALTER TABLE devices ALTER COLUMN secret_hash SET NOT NULL;
ALTER TABLE devices DROP CONSTRAINT devices_kind_check;
ALTER TABLE devices ADD CONSTRAINT devices_kind_check CHECK (kind IN ('ios', 'android', 'web'));
