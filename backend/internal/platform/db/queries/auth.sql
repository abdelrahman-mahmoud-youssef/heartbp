-- name: InsertPatient :exec
INSERT INTO patients (id) VALUES ($1);

-- name: UpsertDevice :one
INSERT INTO devices (id, patient_id, secret_hash, kind, created_at, last_used_at)
VALUES ($1, $2, $3, $4, $5, $5)
ON CONFLICT (secret_hash) DO UPDATE SET last_used_at = EXCLUDED.last_used_at
RETURNING id, patient_id;

-- name: InsertDevice :execrows
INSERT INTO devices (id, patient_id, secret_hash, kind, created_at, last_used_at)
VALUES ($1, $2, $3, $4, $5, $5)
ON CONFLICT (secret_hash) DO NOTHING;

-- name: TouchDeviceBySecret :one
UPDATE devices SET last_used_at = $3
WHERE patient_id = $1 AND secret_hash = $2
RETURNING id;

-- name: TouchDevice :exec
UPDATE devices SET last_used_at = $2 WHERE id = $1;

-- name: ListDevices :many
SELECT id, kind, name, created_at, last_used_at FROM devices WHERE patient_id = $1 ORDER BY created_at, id;

-- name: DeleteDevice :execrows
DELETE FROM devices WHERE id = $1 AND patient_id = $2;

-- name: DeleteLinkCodesOf :exec
DELETE FROM link_codes WHERE patient_id = $1 OR expires_at < $2;

-- name: InsertLinkCode :exec
INSERT INTO link_codes (patient_id, selector_hash, code_hash, expires_at, created_at) VALUES ($1, $2, $3, $4, $5);

-- name: GetLinkCodeForUpdate :one
SELECT patient_id, code_hash, failed_attempts, expires_at FROM link_codes WHERE selector_hash = $1 FOR UPDATE;

-- name: CountLinkCodeFailure :exec
UPDATE link_codes SET failed_attempts = failed_attempts + 1 WHERE patient_id = $1;

-- name: DeleteLinkCode :exec
DELETE FROM link_codes WHERE patient_id = $1;

-- name: DeleteExpiredLinkCodes :execrows
DELETE FROM link_codes WHERE expires_at < $1;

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
INSERT INTO token_families (id, patient_id, device_id, audience) VALUES ($1, $2, $3, $4);

-- name: InsertRefreshToken :exec
INSERT INTO refresh_tokens (token_hash, family_id, expires_at) VALUES ($1, $2, $3);

-- name: InsertAccessToken :exec
INSERT INTO access_tokens (token_hash, family_id, expires_at) VALUES ($1, $2, $3);

-- name: GetRefreshTokenForUpdate :one
SELECT r.family_id, r.expires_at, r.used_at, r.successor_seed, f.patient_id, f.device_id, f.revoked_at, f.audience, d.oauth_client_id
FROM refresh_tokens r
JOIN token_families f ON f.id = r.family_id
LEFT JOIN devices d ON d.id = f.device_id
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
SELECT f.patient_id, f.id AS family_id, f.device_id, f.audience
FROM access_tokens a
JOIN token_families f ON f.id = a.family_id
WHERE a.token_hash = $1 AND a.expires_at > $2 AND f.revoked_at IS NULL;

-- name: DeletePatient :exec
DELETE FROM patients WHERE id = $1;

-- name: GetSuccessorRefreshToken :one
SELECT expires_at, used_at FROM refresh_tokens WHERE token_hash = $1;

-- name: GetAccessTokenExpiry :one
SELECT expires_at FROM access_tokens WHERE token_hash = $1;
