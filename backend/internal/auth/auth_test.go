package auth

import (
	"context"
	"encoding/json/v2"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"reflect"
	"regexp"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
)

var testKey = []byte(strings.Repeat("k", 32))

func TestNewCodeIsSixDigits(t *testing.T) {
	seen := map[string]bool{}
	for range 200 {
		code, err := newCode()
		if err != nil {
			t.Fatal(err)
		}
		if !regexp.MustCompile(`^\d{6}$`).MatchString(code) {
			t.Fatalf("code %q is not six digits", code)
		}
		seen[code] = true
	}
	if len(seen) < 190 {
		t.Errorf("only %d distinct codes in 200", len(seen))
	}
}

func TestCodeMACBindsKeyChallengeAndCode(t *testing.T) {
	id, other := uuid.NewV7(), uuid.NewV7()
	stored := codeMAC(testKey, id, "123456")

	if !codeMatches(testKey, id, "123456", stored) {
		t.Fatal("the right code does not match")
	}
	for name, ok := range map[string]bool{
		"wrong code":      codeMatches(testKey, id, "123457", stored),
		"other challenge": codeMatches(testKey, other, "123456", stored),
		"other key":       codeMatches([]byte(strings.Repeat("x", 32)), id, "123456", stored),
	} {
		if ok {
			t.Errorf("%s matched", name)
		}
	}
	if strings.Contains(string(stored), "123456") {
		t.Error("the stored MAC contains the code")
	}
}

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

func TestWaitBeforeRequest(t *testing.T) {
	limits := config.DefaultAuthLimits()
	now := time.Date(2026, 11, 27, 10, 0, 0, 0, time.UTC)
	ago := func(d time.Duration) *time.Time { t := now.Add(-d); return &t }

	tests := []struct {
		name string
		h    requestHistory
		want time.Duration
	}{
		{"first request", requestHistory{}, 0},
		{"inside the resend cooldown", requestHistory{PhoneCount: 1, LastForPhone: ago(20 * time.Second)}, 40 * time.Second},
		{"after the cooldown", requestHistory{PhoneCount: 1, LastForPhone: ago(61 * time.Second)}, 0},
		{"phone limit reached", requestHistory{PhoneCount: int64(limits.PhoneMaxRequests), LastForPhone: ago(10 * time.Minute)}, limits.PhoneWindow},
		{"ip limit reached", requestHistory{IPCount: int64(limits.IPMaxRequests)}, limits.IPWindow},
		{"just under both limits", requestHistory{PhoneCount: int64(limits.PhoneMaxRequests - 1), IPCount: int64(limits.IPMaxRequests - 1), LastForPhone: ago(time.Hour)}, 0},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := waitBeforeRequest(tc.h, now, limits); got != tc.want {
				t.Errorf("wait = %v, want %v", got, tc.want)
			}
		})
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

func TestNormalizePhone(t *testing.T) {
	tests := []struct {
		input, region, want string
	}{
		{"+20 100 123 4567", "", "+201001234567"},
		{"01001234567", "EG", "+201001234567"},
		{"٠١٠٠١٢٣٤٥٦٧", "EG", "+201001234567"},
		{"+1 650-253-0000", "EG", "+16502530000"},
	}
	for _, tc := range tests {
		got, err := normalizePhone(tc.input, tc.region)
		if err != nil || got != tc.want {
			t.Errorf("normalizePhone(%q, %q) = %q, %v; want %q", tc.input, tc.region, got, err, tc.want)
		}
	}
	for _, bad := range []string{"", "123", "01001234567", "+20 100"} {
		if _, err := normalizePhone(bad, ""); err == nil {
			t.Errorf("normalizePhone(%q) accepted", bad)
		}
	}
}

type graphCall struct {
	path, auth string
	body       map[string]any
}

func fakeGraph(t *testing.T, status int, response string) (*httptest.Server, *[]graphCall) {
	t.Helper()
	var calls []graphCall
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body map[string]any
		if err := json.Unmarshal(raw, &body); err != nil {
			t.Errorf("request body is not JSON: %v", err)
		}
		calls = append(calls, graphCall{path: r.URL.Path, auth: r.Header.Get("Authorization"), body: body})
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = io.WriteString(w, response)
	}))
	t.Cleanup(srv.Close)
	return srv, &calls
}

var whatsappConfig = config.WhatsApp{
	AccessToken:      "test-token",
	PhoneNumberID:    "1029384756",
	TemplateName:     "verification_code",
	TemplateLanguage: "ar",
}

func TestWhatsAppSenderSendsTheAuthenticationTemplate(t *testing.T) {
	srv, calls := fakeGraph(t, http.StatusOK, `{"messaging_product":"whatsapp","contacts":[{"input":"201001234567","wa_id":"201001234567"}],"messages":[{"id":"wamid.X"}]}`)
	sender := NewWhatsAppSender(srv.Client(), srv.URL, whatsappConfig)

	if err := sender.Send(context.Background(), "+201001234567", "482910", 10*time.Minute); err != nil {
		t.Fatal(err)
	}

	if len(*calls) != 1 {
		t.Fatalf("calls = %d", len(*calls))
	}
	call := (*calls)[0]
	if call.path != "/v27.0/1029384756/messages" || call.auth != "Bearer test-token" {
		t.Errorf("path %q auth %q", call.path, call.auth)
	}
	want := `{"messaging_product":"whatsapp","recipient_type":"individual","to":"201001234567","type":"template","template":{"name":"verification_code","language":{"code":"ar"},"components":[{"type":"body","parameters":[{"type":"text","text":"482910"}]},{"type":"button","sub_type":"url","index":"0","parameters":[{"type":"text","text":"482910"}]}]}}`
	var wantBody map[string]any
	if err := json.Unmarshal([]byte(want), &wantBody); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(call.body, wantBody) {
		t.Errorf("body\n got %v\nwant %v", call.body, wantBody)
	}
}

func TestWhatsAppSenderClassifiesErrors(t *testing.T) {
	tests := []struct {
		code      int
		permanent bool
	}{
		{190, true},
		{131026, true},
		{132001, true},
		{130429, false},
		{131056, false},
		{131000, false},
	}
	for _, tc := range tests {
		srv, _ := fakeGraph(t, http.StatusBadRequest, `{"error":{"message":"x","type":"OAuthException","code":`+itoa(tc.code)+`,"fbtrace_id":"A"}}`)
		err := NewWhatsAppSender(srv.Client(), srv.URL, whatsappConfig).Send(context.Background(), "+201001234567", "482910", time.Minute)

		var permanent *PermanentSendError
		if err == nil || errors.As(err, &permanent) != tc.permanent {
			t.Errorf("code %d: err %v, permanent want %v", tc.code, err, tc.permanent)
		}
		if err != nil && strings.Contains(err.Error(), "201001234567") {
			t.Errorf("code %d: error leaks the phone number: %v", tc.code, err)
		}
	}
}

func itoa(n int) string {
	b, _ := json.Marshal(n)
	return string(b)
}
