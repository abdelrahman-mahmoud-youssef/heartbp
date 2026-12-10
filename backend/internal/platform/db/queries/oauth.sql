-- name: InsertOAuthClient :exec
INSERT INTO oauth_clients (client_id, client_name, redirect_uris, created_at) VALUES ($1, $2, $3, $4);

-- name: GetOAuthClient :one
SELECT client_id, client_name, redirect_uris FROM oauth_clients WHERE client_id = $1;

-- name: DeleteUnusedOAuthClients :execrows
DELETE FROM oauth_clients c
WHERE c.created_at < $1 AND NOT EXISTS (SELECT 1 FROM devices d WHERE d.oauth_client_id = c.client_id);

-- name: InsertOAuthRequest :exec
INSERT INTO oauth_requests (handle_hash, client_id, client_name, redirect_uri, code_challenge, state, scope, expires_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8);

-- name: GetOAuthRequest :one
SELECT client_id, client_name, redirect_uri, code_challenge, state, scope, expires_at
FROM oauth_requests WHERE handle_hash = $1 AND expires_at > $2;

-- name: TakeOAuthRequest :one
DELETE FROM oauth_requests WHERE handle_hash = $1 AND expires_at > $2
RETURNING client_id, client_name, redirect_uri, code_challenge, state, scope;

-- name: DeleteExpiredOAuthRequests :execrows
DELETE FROM oauth_requests WHERE expires_at < $1;

-- name: InsertMCPDevice :exec
INSERT INTO devices (id, patient_id, kind, name, oauth_client_id, created_at, last_used_at)
VALUES ($1, $2, 'mcp', $3, $4, $5, $5);

-- name: InsertOAuthCode :exec
INSERT INTO oauth_codes (code_hash, patient_id, device_id, client_id, redirect_uri, code_challenge, scope, expires_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8);

-- name: GetOAuthCodeForUpdate :one
SELECT patient_id, device_id, client_id, redirect_uri, code_challenge, scope, expires_at, used_at, family_id
FROM oauth_codes WHERE code_hash = $1 FOR UPDATE;

-- name: MarkOAuthCodeUsed :exec
UPDATE oauth_codes SET used_at = $2, family_id = $3 WHERE code_hash = $1;

-- name: DeleteExpiredOAuthCodes :execrows
DELETE FROM oauth_codes WHERE expires_at < $1;
