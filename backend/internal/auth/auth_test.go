package auth

import (
	"bytes"
	"strings"
	"testing"
	"time"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
)

var testKey = []byte(strings.Repeat("k", 32))

func TestTokensAreRandomAndStoredOnlyAsHash(t *testing.T) {
	plain, hash := newToken()
	again, _ := newToken()
	if plain == again {
		t.Fatal("two tokens are equal")
	}
	if len(plain) < 43 || string(hash) == plain || string(hashToken(plain)) != string(hash) {
		t.Errorf("token %d chars, hash mismatch", len(plain))
	}
}

func TestRefreshOutcome(t *testing.T) {
	now := time.Date(2026, 11, 27, 10, 0, 0, 0, time.UTC)
	earlier, later := now.Add(-time.Minute), now.Add(time.Hour)

	grace := config.DefaultAuthLimits().RefreshReuseGrace
	halfway, justInside, justOutside := now.Add(-grace/2), now.Add(-grace), now.Add(-grace-time.Second)

	tests := []struct {
		name              string
		usedAt, revokedAt *time.Time
		expiresAt         time.Time
		want              refreshOutcome
	}{
		{"fresh token rotates", nil, nil, later, refreshRotate},
		{"used within the grace window is replayed", &halfway, nil, later, refreshReplayed},
		{"used within the window but expired is rejected", &halfway, nil, now, refreshRejected},
		{"used exactly at the end of the window is replayed", &justInside, nil, later, refreshReplayed},
		{"used before the window is reuse", &justOutside, nil, later, refreshReused},
		{"revoked family is rejected", nil, &earlier, later, refreshRejected},
		{"used token of a revoked family is rejected", &earlier, &earlier, later, refreshRejected},
		{"expired token is rejected", nil, nil, now, refreshRejected},
		{"expired used token is rejected", &earlier, nil, earlier, refreshRejected},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := refreshOutcomeFor(tc.usedAt, tc.revokedAt, tc.expiresAt, now, grace); got != tc.want {
				t.Errorf("outcome = %d, want %d", got, tc.want)
			}
		})
	}
}

func TestSuccessorTokensNeedTheSeed(t *testing.T) {
	seed, otherSeed := newSeed(), newSeed()
	refresh, access := successorTokens(testKey, seed, "token-a")
	again, accessAgain := successorTokens(testKey, seed, "token-a")
	withoutSeed, _ := successorTokens(testKey, nil, "token-a")
	other, _ := successorTokens(testKey, otherSeed, "token-a")
	otherToken, _ := successorTokens(testKey, seed, "token-b")
	otherKey, _ := successorTokens([]byte(strings.Repeat("x", 32)), seed, "token-a")

	if refresh != again || access != accessAgain {
		t.Error("the same seed and token derived different successors")
	}
	for name, v := range map[string]string{"access": access, "no seed": withoutSeed, "other seed": other, "other token": otherToken, "other key": otherKey} {
		if v == refresh {
			t.Errorf("%s gives the same successor", name)
		}
	}
	if len(refresh) < 43 {
		t.Errorf("successor %q is short", refresh)
	}
}

func TestRateLimitAddressGroupsIPv6ByPrefix(t *testing.T) {
	tests := map[string]string{
		"203.0.113.9":          "203.0.113.9",
		"2001:db8:1:2:3:4:5:6": "2001:db8:1:2::/64",
		"2001:db8:1:2:ffff::1": "2001:db8:1:2::/64",
		"::ffff:203.0.113.9":   "::ffff:203.0.113.9",
		"not-an-address":       "not-an-address",
	}
	for in, want := range tests {
		if got := rateLimitAddress(in); got != want {
			t.Errorf("rateLimitAddress(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestDeviceSecretHashIsKeyedAndBoundToTheSecret(t *testing.T) {
	secret := []byte(strings.Repeat("s", deviceSecretBytes))
	stored := deviceSecretHash(testKey, secret)

	if !bytes.Equal(stored, deviceSecretHash(testKey, secret)) {
		t.Fatal("the same secret hashed differently")
	}
	for name, other := range map[string][]byte{
		"other secret": deviceSecretHash(testKey, []byte(strings.Repeat("t", deviceSecretBytes))),
		"other key":    deviceSecretHash([]byte(strings.Repeat("x", 32)), secret),
		"ip label":     ipHash(testKey, string(secret)),
	} {
		if bytes.Equal(other, stored) {
			t.Errorf("%s gives the same hash", name)
		}
	}
	if bytes.Contains(stored, secret) {
		t.Error("the stored hash contains the secret")
	}
}

func TestNewLinkCodeUsesCrockfordBase32(t *testing.T) {
	seen := map[string]bool{}
	for range 500 {
		code := newLinkCode()
		if len(code) != linkCodeLength || strings.Trim(code, linkCodeAlphabet) != "" {
			t.Fatalf("code %q is not 8 Crockford characters", code)
		}
		seen[code] = true
	}
	if len(seen) < 500 {
		t.Errorf("only %d distinct codes in 500", len(seen))
	}
}

func TestNormalizeLinkCode(t *testing.T) {
	tests := []struct {
		in, want string
		ok       bool
	}{
		{"ABCD-EFGH", "ABCDEFGH", true},
		{" abcd efgh ", "ABCDEFGH", true},
		{"OIL0-1234", "01101234", true},
		{"ABCDEFGU", "", false},
		{"ABCDEFG", "", false},
		{"ABCDEFGHJ", "", false},
		{"ABCD_EFGH", "", false},
	}
	for _, tc := range tests {
		got, ok := normalizeLinkCode(tc.in)
		if got != tc.want || ok != tc.ok {
			t.Errorf("normalizeLinkCode(%q) = %q, %v; want %q, %v", tc.in, got, ok, tc.want, tc.ok)
		}
	}
}

func TestLinkCodeHashesAreKeyedAndSplit(t *testing.T) {
	other := []byte(strings.Repeat("x", 32))
	if !bytes.Equal(linkSelectorHash(testKey, "ABCDEFGH"), linkSelectorHash(testKey, "ABCDWXYZ")) {
		t.Error("codes sharing a first half must share a selector")
	}
	for name, pair := range map[string][2][]byte{
		"selector by key":  {linkSelectorHash(testKey, "ABCDEFGH"), linkSelectorHash(other, "ABCDEFGH")},
		"code by key":      {linkCodeHash(testKey, "ABCDEFGH"), linkCodeHash(other, "ABCDEFGH")},
		"code by its tail": {linkCodeHash(testKey, "ABCDEFGH"), linkCodeHash(testKey, "ABCDEFGJ")},
	} {
		if bytes.Equal(pair[0], pair[1]) {
			t.Errorf("%s: hashes are equal", name)
		}
	}
}
