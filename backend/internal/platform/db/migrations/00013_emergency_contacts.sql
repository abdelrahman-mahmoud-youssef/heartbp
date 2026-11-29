-- +goose Up
CREATE TABLE emergency_contacts (
    id uuid PRIMARY KEY,
    patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
    name text NOT NULL,
    phone_e164 text NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    deleted_at timestamptz,
    version bigint NOT NULL,
    change_seq bigint NOT NULL,
    CONSTRAINT emergency_contacts_phone_ck CHECK (phone_e164 ~ '^\+[1-9][0-9]{6,14}$')
);
CREATE INDEX emergency_contacts_patient_seq_idx ON emergency_contacts (patient_id, change_seq);

-- +goose Down
DROP TABLE emergency_contacts;
