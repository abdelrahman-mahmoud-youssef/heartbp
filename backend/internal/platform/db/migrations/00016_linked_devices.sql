-- +goose Up
CREATE TABLE devices (
    id uuid PRIMARY KEY,
    patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
    secret_hash bytea NOT NULL UNIQUE,
    kind text CHECK (kind IN ('ios', 'android', 'web')),
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX devices_patient_idx ON devices (patient_id);

INSERT INTO devices (id, patient_id, secret_hash, created_at, last_used_at)
SELECT gen_random_uuid(), id, device_secret_hash, created_at, created_at
FROM patients
WHERE device_secret_hash IS NOT NULL;

ALTER TABLE patients DROP COLUMN device_secret_hash;

ALTER TABLE token_families ADD COLUMN device_id uuid REFERENCES devices (id) ON DELETE CASCADE;
UPDATE token_families f SET device_id = d.id FROM devices d WHERE d.patient_id = f.patient_id;
CREATE INDEX token_families_device_idx ON token_families (device_id);

CREATE TABLE link_codes (
    patient_id uuid PRIMARY KEY REFERENCES patients (id) ON DELETE CASCADE,
    selector_hash bytea NOT NULL UNIQUE,
    code_hash bytea NOT NULL,
    failed_attempts integer NOT NULL DEFAULT 0,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL
);
CREATE INDEX link_codes_expires_idx ON link_codes (expires_at);

-- +goose Down
DROP TABLE link_codes;
DROP INDEX token_families_device_idx;
ALTER TABLE token_families DROP COLUMN device_id;
ALTER TABLE patients ADD COLUMN device_secret_hash bytea UNIQUE;
UPDATE patients p SET device_secret_hash = d.secret_hash
FROM (SELECT DISTINCT ON (patient_id) patient_id, secret_hash FROM devices ORDER BY patient_id, created_at) d
WHERE d.patient_id = p.id;
DROP TABLE devices;
