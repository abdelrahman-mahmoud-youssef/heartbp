-- +goose Up
ALTER TABLE bp_readings DROP CONSTRAINT bp_readings_source_ck;
ALTER TABLE bp_readings ADD CONSTRAINT bp_readings_source_ck CHECK (source = 'manual');

-- +goose Down
ALTER TABLE bp_readings DROP CONSTRAINT bp_readings_source_ck;
ALTER TABLE bp_readings ADD CONSTRAINT bp_readings_source_ck CHECK (source IN ('manual', 'bluetooth', 'health_import'));
