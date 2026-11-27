-- +goose Up
-- Rate limits now key on a phone hash that outlives account deletion. Open challenges live minutes, so dropping them is safe.
DELETE FROM otp_challenges;
ALTER TABLE otp_challenges ADD COLUMN phone_hash bytea NOT NULL;
ALTER TABLE otp_challenges ALTER COLUMN phone_e164 DROP NOT NULL;
DROP INDEX otp_challenges_phone_created_idx;
CREATE INDEX otp_challenges_phone_hash_created_idx ON otp_challenges (phone_hash, created_at DESC);

-- +goose Down
DELETE FROM otp_challenges;
DROP INDEX otp_challenges_phone_hash_created_idx;
ALTER TABLE otp_challenges ALTER COLUMN phone_e164 SET NOT NULL;
ALTER TABLE otp_challenges DROP COLUMN phone_hash;
CREATE INDEX otp_challenges_phone_created_idx ON otp_challenges (phone_e164, created_at DESC);
