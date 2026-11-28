-- +goose Up
-- The checks repeat the API's reject tier (internal/readings) so no other writer can store an impossible value.
CREATE TABLE bp_readings (
    id uuid PRIMARY KEY,
    patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
    systolic_mmhg smallint NOT NULL,
    diastolic_mmhg smallint NOT NULL,
    pulse_bpm smallint,
    measured_at timestamptz NOT NULL,
    time_zone text NOT NULL,
    arm text,
    position text,
    source text NOT NULL,
    note text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    deleted_at timestamptz,
    version bigint NOT NULL,
    change_seq bigint NOT NULL,
    CONSTRAINT bp_readings_pressure_ck CHECK (
        diastolic_mmhg >= 1 AND systolic_mmhg <= 299 AND systolic_mmhg > diastolic_mmhg
    ),
    CONSTRAINT bp_readings_pulse_ck CHECK (pulse_bpm IS NULL OR pulse_bpm BETWEEN 1 AND 299),
    CONSTRAINT bp_readings_arm_ck CHECK (arm IS NULL OR arm IN ('left', 'right')),
    CONSTRAINT bp_readings_position_ck CHECK (position IS NULL OR position IN ('sitting', 'standing', 'lying')),
    CONSTRAINT bp_readings_source_ck CHECK (source IN ('manual', 'bluetooth', 'health_import'))
);
CREATE INDEX bp_readings_patient_seq_idx ON bp_readings (patient_id, change_seq);

CREATE TABLE bp_targets (
    id uuid PRIMARY KEY,
    patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
    systolic_upper_mmhg smallint NOT NULL,
    systolic_lower_mmhg smallint,
    diastolic_upper_mmhg smallint NOT NULL,
    diastolic_lower_mmhg smallint,
    pulse_lower_bpm smallint,
    pulse_upper_bpm smallint,
    set_by text NOT NULL,
    effective_from timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    deleted_at timestamptz,
    version bigint NOT NULL,
    change_seq bigint NOT NULL,
    CONSTRAINT bp_targets_set_by_ck CHECK (set_by IN ('patient', 'doctor')),
    CONSTRAINT bp_targets_systolic_ck CHECK (systolic_lower_mmhg IS NULL OR systolic_lower_mmhg < systolic_upper_mmhg),
    CONSTRAINT bp_targets_diastolic_ck CHECK (diastolic_lower_mmhg IS NULL OR diastolic_lower_mmhg < diastolic_upper_mmhg),
    CONSTRAINT bp_targets_pulse_ck CHECK (pulse_lower_bpm IS NULL OR pulse_upper_bpm IS NULL OR pulse_lower_bpm < pulse_upper_bpm)
);
CREATE INDEX bp_targets_patient_seq_idx ON bp_targets (patient_id, change_seq);

-- Append-only: application code inserts rows and never updates or deletes them.
CREATE TABLE audit_events (
    id uuid PRIMARY KEY,
    patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
    kind text NOT NULL,
    ref_id uuid,
    actor text NOT NULL,
    occurred_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    change_seq bigint NOT NULL,
    CONSTRAINT audit_events_kind_ck CHECK (kind IN (
        'alert_raised', 'alert_delivered', 'emergency_started', 'contact_notified',
        'call_launched', 'emergency_ended', 'target_changed'
    )),
    CONSTRAINT audit_events_actor_ck CHECK (actor IN ('patient', 'doctor', 'system'))
);
CREATE INDEX audit_events_patient_seq_idx ON audit_events (patient_id, change_seq);

-- +goose Down
DROP TABLE audit_events;
DROP TABLE bp_targets;
DROP TABLE bp_readings;
