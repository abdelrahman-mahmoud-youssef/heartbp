package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"net/netip"
)

const deviceSecretBytes = 32

// Keyed, so a copy of the database alone cannot be used to test guessed secrets.
func deviceSecretHash(key, secret []byte) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte("device:"))
	mac.Write(secret)
	return mac.Sum(nil)
}

func ipHash(key []byte, ip string) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte("ip:"))
	mac.Write([]byte(ip))
	return mac.Sum(nil)
}

// Tokens carry 256 random bits, so an unkeyed hash is enough to keep the stored form useless.
func newToken() (plain string, hash []byte) {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	plain = base64.RawURLEncoding.EncodeToString(b)
	return plain, hashToken(plain)
}

// A per-rotation random seed keeps the chain from being computable from the key and one old token.
func successorTokens(key, seed []byte, refreshToken string) (refresh, access string) {
	subkey := hmac.New(sha256.New, key)
	subkey.Write([]byte("refresh-successor"))
	derive := func(label string) string {
		mac := hmac.New(sha256.New, subkey.Sum(nil))
		mac.Write([]byte(label))
		mac.Write(seed)
		mac.Write([]byte(refreshToken))
		return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	}
	return derive("refresh:"), derive("access:")
}

func newSeed() []byte {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return b
}

// An IPv6 client controls a whole /64, so the per-IP limit counts the prefix.
func rateLimitAddress(ip string) string {
	addr, err := netip.ParseAddr(ip)
	if err != nil || addr.Is4() || addr.Is4In6() {
		return ip
	}
	prefix, err := addr.Prefix(64)
	if err != nil {
		return ip
	}
	return prefix.String()
}

func hashToken(plain string) []byte {
	sum := sha256.Sum256([]byte(plain))
	return sum[:]
}
