-- name: UpsertDevicePatient :one
INSERT INTO patients (id, device_secret_hash) VALUES ($1, $2)
ON CONFLICT (device_secret_hash) DO UPDATE SET device_secret_hash = EXCLUDED.device_secret_hash
RETURNING id;

-- name: GetDeviceSecretHash :one
SELECT device_secret_hash FROM patients WHERE id = $1;

-- name: LockAuthAttempts :exec
SELECT pg_advisory_xact_lock(hashtextextended('auth_attempts', 0));

-- name: SetAuthAttemptLockTimeout :exec
SET LOCAL lock_timeout = '2s';

-- name: CountAuthAttemptsSince :one
SELECT count(*) FROM auth_attempts WHERE kind = $1 AND ip_hash = $2 AND created_at > $3;

-- name: InsertAuthAttempt :exec
INSERT INTO auth_attempts (kind, ip_hash, created_at) VALUES ($1, $2, $3);

-- name: DeleteAuthAttemptsBefore :execrows
DELETE FROM auth_attempts WHERE created_at < $1;

-- name: InsertTokenFamily :exec
INSERT INTO token_families (id, patient_id) VALUES ($1, $2);

-- name: InsertRefreshToken :exec
INSERT INTO refresh_tokens (token_hash, family_id, expires_at) VALUES ($1, $2, $3);

-- name: InsertAccessToken :exec
INSERT INTO access_tokens (token_hash, family_id, expires_at) VALUES ($1, $2, $3);

-- name: GetRefreshTokenForUpdate :one
SELECT r.family_id, r.expires_at, r.used_at, r.successor_seed, f.patient_id, f.revoked_at
FROM refresh_tokens r
JOIN token_families f ON f.id = r.family_id
WHERE r.token_hash = $1
FOR UPDATE OF r, f;

-- name: MarkRefreshTokenUsed :exec
UPDATE refresh_tokens SET used_at = $2, successor_seed = $3 WHERE token_hash = $1;

-- name: ClearSuccessorSeeds :execrows
UPDATE refresh_tokens SET successor_seed = NULL WHERE successor_seed IS NOT NULL AND used_at < $1;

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

-- name: GetSuccessorRefreshToken :one
SELECT expires_at, used_at FROM refresh_tokens WHERE token_hash = $1;

-- name: GetAccessTokenExpiry :one
SELECT expires_at FROM access_tokens WHERE token_hash = $1;
