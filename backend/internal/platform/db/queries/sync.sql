-- name: LockPatientSync :exec
SELECT pg_advisory_xact_lock(hashtextextended(sqlc.arg(patient_id)::uuid::text, 1));

-- name: GetMedicationForUpdate :one
SELECT * FROM medications WHERE id = $1 FOR UPDATE;

-- name: InsertMedication :one
INSERT INTO medications (
    id, patient_id, name, dose_text, instructions, start_date, end_date, active,
    created_at, updated_at, deleted_at, version, change_seq
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 1, nextval('sync_change_seq')
)
RETURNING *;

-- name: UpdateMedication :one
UPDATE medications SET
    name = $2, dose_text = $3, instructions = $4, start_date = $5, end_date = $6, active = $7,
    updated_at = $8, deleted_at = $9, version = version + 1, change_seq = nextval('sync_change_seq')
WHERE id = $1
RETURNING *;

-- name: GetScheduleForUpdate :one
SELECT * FROM medication_schedules WHERE id = $1 FOR UPDATE;

-- name: InsertSchedule :one
INSERT INTO medication_schedules (
    id, patient_id, medication_id, time_of_day, weekdays, created_at, updated_at, deleted_at, version, change_seq
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, 1, nextval('sync_change_seq')
)
RETURNING *;

-- name: UpdateSchedule :one
UPDATE medication_schedules SET
    time_of_day = $2, weekdays = $3, updated_at = $4, deleted_at = $5,
    version = version + 1, change_seq = nextval('sync_change_seq')
WHERE id = $1
RETURNING *;

-- name: GetDoseEventForUpdate :one
SELECT * FROM dose_events WHERE id = $1 FOR UPDATE;

-- name: GetDoseEventBySlotForUpdate :one
SELECT * FROM dose_events
WHERE patient_id = $1 AND medication_id = $2 AND scheduled_local = $3
FOR UPDATE;

-- name: InsertDoseEvent :one
INSERT INTO dose_events (
    id, patient_id, medication_id, schedule_id, scheduled_local, scheduled_at, status, acted_at,
    created_at, updated_at, deleted_at, version, change_seq
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 1, nextval('sync_change_seq')
)
RETURNING *;

-- name: UpdateDoseEvent :one
UPDATE dose_events SET
    status = $2, acted_at = $3, updated_at = $4, deleted_at = $5,
    version = version + 1, change_seq = nextval('sync_change_seq')
WHERE id = $1
RETURNING *;

-- name: MedicationOwnedBy :one
SELECT EXISTS (SELECT 1 FROM medications WHERE id = $1 AND patient_id = $2);

-- name: ScheduleOwnedBy :one
SELECT EXISTS (
    SELECT 1 FROM medication_schedules WHERE id = $1 AND patient_id = $2 AND medication_id = $3
);

-- name: MedicationsSince :many
SELECT * FROM medications
WHERE patient_id = $1 AND change_seq > $2
ORDER BY change_seq
LIMIT $3;

-- name: SchedulesSince :many
SELECT * FROM medication_schedules
WHERE patient_id = $1 AND change_seq > $2
ORDER BY change_seq
LIMIT $3;

-- name: DoseEventsSince :many
SELECT * FROM dose_events
WHERE patient_id = $1 AND change_seq > $2
ORDER BY change_seq
LIMIT $3;
