-- name: CountChallengesByPhoneSince :one
SELECT count(*) FROM otp_challenges WHERE phone_hash = $1 AND created_at > $2;

-- name: CountChallengesByIPSince :one
SELECT count(*) FROM otp_challenges WHERE ip_hash = $1 AND created_at > $2;

-- name: LatestChallengeCreatedAt :one
SELECT created_at FROM otp_challenges WHERE phone_hash = $1 ORDER BY created_at DESC LIMIT 1;

-- name: InsertChallenge :exec
INSERT INTO otp_challenges (id, phone_e164, phone_hash, ip_hash, created_at) VALUES ($1, $2, $3, $4, $5);

-- name: GetChallengeForSend :one
SELECT phone_e164, phone_hash, created_at, consumed_at FROM otp_challenges WHERE id = $1 FOR UPDATE;

-- name: SetChallengeCode :execrows
UPDATE otp_challenges SET code_hmac = $2, expires_at = $3 WHERE id = $1 AND consumed_at IS NULL;

-- name: LatestOpenChallengeForUpdate :one
SELECT id, code_hmac, expires_at, attempts
FROM otp_challenges
WHERE phone_hash = $1 AND consumed_at IS NULL AND code_hmac IS NOT NULL
ORDER BY created_at DESC
LIMIT 1
FOR UPDATE;

-- name: IncrementChallengeAttempts :exec
UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = $1;

-- name: ConsumeChallenge :exec
UPDATE otp_challenges SET consumed_at = $2 WHERE id = $1;

-- name: UpsertPatient :one
INSERT INTO patients (id, phone_e164) VALUES ($1, $2)
ON CONFLICT (phone_e164) DO UPDATE SET phone_e164 = EXCLUDED.phone_e164
RETURNING id;

-- name: GetPatientPhone :one
SELECT phone_e164 FROM patients WHERE id = $1;

-- name: InsertTokenFamily :exec
INSERT INTO token_families (id, patient_id) VALUES ($1, $2);

-- name: InsertRefreshToken :exec
INSERT INTO refresh_tokens (token_hash, family_id, expires_at) VALUES ($1, $2, $3);

-- name: InsertAccessToken :exec
INSERT INTO access_tokens (token_hash, family_id, expires_at) VALUES ($1, $2, $3);

-- name: GetRefreshTokenForUpdate :one
SELECT r.family_id, r.expires_at, r.used_at, f.patient_id, f.revoked_at
FROM refresh_tokens r
JOIN token_families f ON f.id = r.family_id
WHERE r.token_hash = $1
FOR UPDATE OF r, f;

-- name: MarkRefreshTokenUsed :exec
UPDATE refresh_tokens SET used_at = $2 WHERE token_hash = $1;

-- name: RevokeTokenFamily :exec
UPDATE token_families SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL;

-- name: DeleteFamilyAccessTokens :exec
DELETE FROM access_tokens WHERE family_id = $1;

-- name: AuthenticateAccessToken :one
SELECT f.patient_id, f.id AS family_id
FROM access_tokens a
JOIN token_families f ON f.id = a.family_id
WHERE a.token_hash = $1 AND a.expires_at > $2 AND f.revoked_at IS NULL;

-- name: DeletePatient :exec
DELETE FROM patients WHERE id = $1;

-- name: ScrubChallenges :exec
UPDATE otp_challenges SET phone_e164 = NULL, code_hmac = NULL, consumed_at = coalesce(consumed_at, $2)
WHERE phone_hash = $1;

-- name: LockPhone :exec
SELECT pg_advisory_xact_lock(hashtextextended(sqlc.arg(phone_e164)::text, 0));

-- name: CloseOlderChallenges :exec
UPDATE otp_challenges SET consumed_at = $3
WHERE phone_hash = $1 AND created_at < $2 AND consumed_at IS NULL;

-- name: LockIP :exec
SELECT pg_advisory_xact_lock(hashtextextended(encode(sqlc.arg(ip_hash)::bytea, 'hex'), 2));
