-- name: AssistantLatestReading :one
SELECT systolic_mmhg, diastolic_mmhg, pulse_bpm, measured_at, time_zone
FROM bp_readings
WHERE patient_id = $1 AND deleted_at IS NULL
ORDER BY measured_at DESC, id DESC
LIMIT 1;

-- name: AssistantReadingsBetween :many
SELECT systolic_mmhg, diastolic_mmhg, pulse_bpm, measured_at, time_zone
FROM bp_readings
WHERE patient_id = $1 AND deleted_at IS NULL AND measured_at >= sqlc.arg(from_at) AND measured_at <= sqlc.arg(to_at)
ORDER BY measured_at, id;

-- name: AssistantCurrentTargets :one
SELECT systolic_upper_mmhg, systolic_lower_mmhg, diastolic_upper_mmhg, diastolic_lower_mmhg,
       pulse_lower_bpm, pulse_upper_bpm, set_by, effective_from
FROM bp_targets
WHERE patient_id = $1 AND deleted_at IS NULL AND effective_from <= sqlc.arg(at)
ORDER BY effective_from DESC, id DESC
LIMIT 1;

-- name: AssistantActiveMedications :many
SELECT id, name, dose_text, instructions
FROM medications
WHERE patient_id = $1 AND deleted_at IS NULL AND active
ORDER BY name, id;

-- name: AssistantSchedules :many
SELECT medication_id, time_of_day, weekdays
FROM medication_schedules
WHERE patient_id = $1 AND deleted_at IS NULL
ORDER BY time_of_day, id;

-- name: AssistantDoseEvents :many
SELECT medication_id, scheduled_local, scheduled_at, status
FROM dose_events
WHERE patient_id = $1 AND deleted_at IS NULL
  AND scheduled_local >= sqlc.arg(from_local)::text AND scheduled_local < sqlc.arg(to_local)::text
ORDER BY scheduled_local, id;
