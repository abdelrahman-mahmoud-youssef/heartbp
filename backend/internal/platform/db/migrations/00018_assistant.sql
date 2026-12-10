-- +goose Up
ALTER TABLE patients ADD COLUMN assistant_consent_at timestamptz;

CREATE TABLE assistant_usage (
    patient_id uuid NOT NULL REFERENCES patients (id) ON DELETE CASCADE,
    day date NOT NULL,
    messages integer NOT NULL CONSTRAINT assistant_usage_messages_ck CHECK (messages >= 0),
    PRIMARY KEY (patient_id, day)
);
CREATE INDEX assistant_usage_day_idx ON assistant_usage (day);

CREATE TABLE assistant_spend (
    day date PRIMARY KEY,
    micro_usd bigint NOT NULL
);

-- +goose Down
DROP TABLE assistant_spend;
DROP TABLE assistant_usage;
ALTER TABLE patients DROP COLUMN assistant_consent_at;
