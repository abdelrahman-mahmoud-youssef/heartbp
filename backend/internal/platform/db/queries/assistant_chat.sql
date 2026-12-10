-- name: AssistantConsentAt :one
SELECT assistant_consent_at FROM patients WHERE id = $1;

-- name: SetAssistantConsent :exec
UPDATE patients SET assistant_consent_at = $2 WHERE id = $1;

-- name: CountAssistantMessage :one
INSERT INTO assistant_usage (patient_id, day, messages) VALUES ($1, $2, 1)
ON CONFLICT (patient_id, day) DO UPDATE SET messages = assistant_usage.messages + 1
WHERE assistant_usage.messages < sqlc.arg(max_messages)::bigint
RETURNING messages;

-- name: UncountAssistantMessage :exec
UPDATE assistant_usage SET messages = messages - 1 WHERE patient_id = $1 AND day = $2 AND messages > 0;

-- name: AssistantMessagesOn :one
SELECT coalesce((SELECT messages FROM assistant_usage WHERE patient_id = $1 AND day = $2), 0)::int AS messages;

-- name: ReserveAssistantSpend :one
INSERT INTO assistant_spend (day, micro_usd) VALUES ($1, sqlc.arg(amount)::bigint)
ON CONFLICT (day) DO UPDATE SET micro_usd = assistant_spend.micro_usd + EXCLUDED.micro_usd
WHERE assistant_spend.micro_usd + EXCLUDED.micro_usd <= sqlc.arg(cap_micro_usd)::bigint
RETURNING micro_usd;

-- name: SettleAssistantSpend :exec
UPDATE assistant_spend SET micro_usd = micro_usd + sqlc.arg(delta)::bigint WHERE day = $1;

-- name: DeleteOldAssistantUsage :execrows
DELETE FROM assistant_usage WHERE day < $1;
