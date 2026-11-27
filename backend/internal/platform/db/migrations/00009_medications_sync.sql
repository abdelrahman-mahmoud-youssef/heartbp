-- +goose Up
CREATE SEQUENCE sync_change_seq;

CREATE TABLE medications (
    id uuid PRIMARY KEY,
    patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
    name text NOT NULL,
    dose_text text NOT NULL,
    instructions text,
    start_date date NOT NULL,
    end_date date,
    active boolean NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    deleted_at timestamptz,
    version bigint NOT NULL,
    change_seq bigint NOT NULL,
    CONSTRAINT medications_dates_ck CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE INDEX medications_patient_seq_idx ON medications (patient_id, change_seq);

CREATE TABLE medication_schedules (
    id uuid PRIMARY KEY,
    patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
    medication_id uuid NOT NULL REFERENCES medications (id) ON DELETE CASCADE,
    time_of_day text NOT NULL,
    weekdays smallint NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    deleted_at timestamptz,
    version bigint NOT NULL,
    change_seq bigint NOT NULL,
    CONSTRAINT medication_schedules_time_ck CHECK (time_of_day ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    CONSTRAINT medication_schedules_weekdays_ck CHECK (weekdays BETWEEN 1 AND 127)
);
CREATE INDEX medication_schedules_patient_seq_idx ON medication_schedules (patient_id, change_seq);
CREATE INDEX medication_schedules_medication_idx ON medication_schedules (medication_id);

CREATE TABLE dose_events (
    id uuid PRIMARY KEY,
    patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
    medication_id uuid NOT NULL REFERENCES medications (id) ON DELETE CASCADE,
    schedule_id uuid NOT NULL REFERENCES medication_schedules (id) ON DELETE CASCADE,
    scheduled_local text NOT NULL,
    scheduled_at timestamptz NOT NULL,
    status text NOT NULL,
    acted_at timestamptz,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    deleted_at timestamptz,
    version bigint NOT NULL,
    change_seq bigint NOT NULL,
    CONSTRAINT dose_events_status_ck CHECK (status IN ('pending', 'taken', 'skipped', 'missed')),
    CONSTRAINT dose_events_slot_uq UNIQUE (patient_id, medication_id, scheduled_local)
);
CREATE INDEX dose_events_patient_seq_idx ON dose_events (patient_id, change_seq);

-- +goose Down
DROP TABLE dose_events;
DROP TABLE medication_schedules;
DROP TABLE medications;
DROP SEQUENCE sync_change_seq;
