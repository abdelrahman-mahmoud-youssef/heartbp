//go:build integration

package auth_test

import (
	"encoding/json/v2"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth/authtest"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
)

const phone = "+201001234567"

func TestSignInFlow(t *testing.T) {
	h := authtest.New(t)

	first := h.SignIn(t, phone)
	if first.PatientID == "" || first.AccessToken == "" || first.RefreshToken == "" {
		t.Fatalf("session = %+v", first)
	}
	if got := first.AccessExpiresAt.Sub(h.Clock.Now()); got != h.Limits.AccessTokenLifetime {
		t.Errorf("access lifetime = %v", got)
	}

	h.Clock.Advance(h.Limits.ResendCooldown)
	second := h.SignIn(t, phone)
	if second.PatientID != first.PatientID {
		t.Errorf("signing in again made a new patient: %s, %s", first.PatientID, second.PatientID)
	}

	h.Clock.Advance(h.Limits.ResendCooldown)
	other := h.SignIn(t, "+201001234568")
	if other.PatientID == first.PatientID {
		t.Error("two numbers share a patient")
	}

	var stored int
	if err := h.Pool.QueryRow(t.Context(), `SELECT count(*) FROM otp_challenges WHERE code_hmac IS NOT NULL AND length(code_hmac) = 32`).Scan(&stored); err != nil || stored != 3 {
		t.Errorf("challenges with a 32-byte MAC = %d, %v", stored, err)
	}
}

func TestSignInThroughTheWhatsAppSender(t *testing.T) {
	codes := make(chan string, 16)
	var mu sync.Mutex
	failWith := 0
	graph := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var msg struct {
			Template struct {
				Components []struct {
					Parameters []struct {
						Text string `json:"text"`
					} `json:"parameters"`
				} `json:"components"`
			} `json:"template"`
		}
		if err := json.UnmarshalRead(r.Body, &msg); err != nil || len(msg.Template.Components) == 0 {
			http.Error(w, "bad body", http.StatusBadRequest)
			return
		}
		mu.Lock()
		code := failWith
		mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		if code != 0 {
			w.WriteHeader(http.StatusBadRequest)
			fmt.Fprintf(w, `{"error":{"message":"x","type":"OAuthException","code":%d,"fbtrace_id":"A"}}`, code)
			return
		}
		codes <- msg.Template.Components[0].Parameters[0].Text
		_, _ = w.Write([]byte(`{"messaging_product":"whatsapp","messages":[{"id":"wamid.X"}]}`))
	}))
	t.Cleanup(graph.Close)
	sender := auth.NewWhatsAppSender(graph.Client(), graph.URL, config.WhatsApp{
		AccessToken: "test-token", PhoneNumberID: "1029384756", TemplateName: "verification_code", TemplateLanguage: "ar",
	})
	h := authtest.NewWithSender(t, sender, codes)

	if s := h.SignIn(t, phone); s.AccessToken == "" {
		t.Fatal("no session")
	}
	h.WaitForSendJob(t, "completed")

	mu.Lock()
	failWith = 131026
	mu.Unlock()
	h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", `{"phone":"+201001234568"}`)
	if attempt := h.WaitForSendJob(t, "cancelled"); attempt != 1 {
		t.Errorf("an undeliverable number was tried %d times", attempt)
	}

	mu.Lock()
	failWith = 130429
	mu.Unlock()
	h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", `{"phone":"+201001234569"}`)
	if attempt := h.WaitForSendJob(t, "discarded"); attempt != 3 {
		t.Errorf("a throttled send was tried %d times, want 3", attempt)
	}
}

func TestRequestCodeLooksTheSameForUnknownNumbers(t *testing.T) {
	h := authtest.New(t)
	h.SignIn(t, phone)

	h.Clock.Advance(h.Limits.ResendCooldown)
	known := h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", `{"phone":"`+phone+`"}`)
	unknown := h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", `{"phone":"+201009999999"}`)
	if known.Code != unknown.Code || known.Body != unknown.Body {
		t.Errorf("known %d %s, unknown %d %s", known.Code, known.Body, unknown.Code, unknown.Body)
	}
}

func TestRequestCodeRateLimits(t *testing.T) {
	h := authtest.New(t)
	request := func(p string) authtest.Response {
		return h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", `{"phone":"`+p+`"}`)
	}

	if res := request(phone); res.Code != http.StatusAccepted || res.Body != `{"resend_after_seconds":60}` {
		t.Fatalf("first = %d %q", res.Code, res.Body)
	}
	res := request(phone)
	if res.Code != http.StatusTooManyRequests || !strings.Contains(res.Body, `"code":"rate_limited"`) || res.Header.Get("Retry-After") != "60" {
		t.Fatalf("inside cooldown = %d %s retry %q", res.Code, res.Body, res.Header.Get("Retry-After"))
	}

	for range h.Limits.PhoneMaxRequests - 1 {
		h.Clock.Advance(h.Limits.ResendCooldown)
		if res := request(phone); res.Code != http.StatusAccepted {
			t.Fatalf("within the hourly limit = %d %s", res.Code, res.Body)
		}
	}
	h.Clock.Advance(h.Limits.ResendCooldown)
	if res := request(phone); res.Code != http.StatusTooManyRequests {
		t.Fatalf("over the hourly limit = %d", res.Code)
	}
	h.Clock.Advance(h.Limits.PhoneWindow)
	if res := request(phone); res.Code != http.StatusAccepted {
		t.Fatalf("after the window = %d %s", res.Code, res.Body)
	}

}

func TestRequestCodeLimitsEachIP(t *testing.T) {
	h := authtest.New(t)
	request := func(i int) authtest.Response {
		return h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", fmt.Sprintf(`{"phone":"+20100123%04d"}`, i))
	}
	for i := range h.Limits.IPMaxRequests {
		if res := request(i); res.Code != http.StatusAccepted {
			t.Fatalf("request %d = %d %s", i, res.Code, res.Body)
		}
	}
	if res := request(h.Limits.IPMaxRequests); res.Code != http.StatusTooManyRequests {
		t.Fatalf("over the IP limit = %d %s", res.Code, res.Body)
	}
}

func TestConcurrentRequestsCannotExceedTheIPLimit(t *testing.T) {
	h := authtest.New(t)
	total := h.Limits.IPMaxRequests + 10
	codes := make(chan int, total)
	var wg sync.WaitGroup
	for i := range total {
		wg.Go(func() {
			codes <- h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", fmt.Sprintf(`{"phone":"+20100123%04d"}`, i)).Code
		})
	}
	wg.Wait()
	close(codes)
	accepted := 0
	for c := range codes {
		if c == http.StatusAccepted {
			accepted++
		}
	}
	if accepted != h.Limits.IPMaxRequests {
		t.Errorf("%d of %d parallel requests accepted, want %d", accepted, total, h.Limits.IPMaxRequests)
	}
}

func TestVerifyWrongCodesLockTheChallenge(t *testing.T) {
	h := authtest.New(t)
	h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", `{"phone":"`+phone+`"}`)
	code := h.Code(t)
	wrong := "000000"
	if code == wrong {
		wrong = "111111"
	}
	verify := func(c string) authtest.Response {
		return h.Do(t, http.MethodPost, "/v1/auth/otp/verify", "", `{"phone":"`+phone+`","code":"`+c+`"}`)
	}

	for i := 1; i < h.Limits.CodeMaxAttempts; i++ {
		if res := verify(wrong); res.Code != http.StatusUnauthorized || !strings.Contains(res.Body, `"otp_invalid"`) {
			t.Fatalf("wrong code %d = %d %s", i, res.Code, res.Body)
		}
	}
	if res := verify(wrong); res.Code != http.StatusTooManyRequests || !strings.Contains(res.Body, `"otp_locked"`) {
		t.Fatalf("last wrong code = %d %s", res.Code, res.Body)
	}
	if res := verify(code); res.Code != http.StatusTooManyRequests {
		t.Fatalf("right code after lock = %d %s", res.Code, res.Body)
	}
}

func TestVerifyRejectsExpiredAndReusedCodes(t *testing.T) {
	h := authtest.New(t)
	h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", `{"phone":"`+phone+`"}`)
	code := h.Code(t)
	verify := func() authtest.Response {
		return h.Do(t, http.MethodPost, "/v1/auth/otp/verify", "", `{"phone":"`+phone+`","code":"`+code+`"}`)
	}

	h.Clock.Advance(h.Limits.CodeLifetime)
	if res := verify(); res.Code != http.StatusUnauthorized || !strings.Contains(res.Body, `"otp_expired"`) {
		t.Fatalf("expired = %d %s", res.Code, res.Body)
	}

	h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", `{"phone":"`+phone+`"}`)
	code = h.Code(t)
	if res := verify(); res.Code != http.StatusOK {
		t.Fatalf("fresh code = %d %s", res.Code, res.Body)
	}
	if res := verify(); res.Code != http.StatusUnauthorized {
		t.Fatalf("reused code = %d %s", res.Code, res.Body)
	}
}

func TestResendInvalidatesTheOlderCode(t *testing.T) {
	h := authtest.New(t)
	h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", `{"phone":"`+phone+`"}`)
	old := h.Code(t)
	h.Clock.Advance(h.Limits.ResendCooldown)
	h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", `{"phone":"`+phone+`"}`)
	fresh := h.Code(t)
	if old == fresh {
		t.Skip("the two random codes happen to be equal")
	}

	if res := h.Do(t, http.MethodPost, "/v1/auth/otp/verify", "", `{"phone":"`+phone+`","code":"`+old+`"}`); res.Code != http.StatusUnauthorized {
		t.Fatalf("old code = %d %s", res.Code, res.Body)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/otp/verify", "", `{"phone":"`+phone+`","code":"`+fresh+`"}`); res.Code != http.StatusOK {
		t.Fatalf("fresh code = %d %s", res.Code, res.Body)
	}
}

func TestRefreshRotatesAndReuseRevokesTheFamily(t *testing.T) {
	h := authtest.New(t)
	s := h.SignIn(t, phone)
	refresh := func(token string) authtest.Response {
		return h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+token+`"}`)
	}

	res := refresh(s.RefreshToken)
	if res.Code != http.StatusOK {
		t.Fatalf("refresh = %d %s", res.Code, res.Body)
	}
	var next authtest.Session
	res.Decode(t, &next)
	if next.RefreshToken == s.RefreshToken || next.AccessToken == s.AccessToken || next.PatientID != s.PatientID {
		t.Fatalf("refresh did not rotate: %+v", next)
	}

	a, b := next, refresh2(t, h, next.RefreshToken)
	if res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+a.RefreshToken+`"}`); res.Code != http.StatusUnauthorized || !strings.Contains(res.Body, `"refresh_invalid"`) {
		t.Fatalf("reused refresh token = %d %s", res.Code, res.Body)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+b.RefreshToken+`"}`); res.Code != http.StatusUnauthorized {
		t.Fatalf("the newest refresh token survived reuse = %d %s", res.Code, res.Body)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/logout", b.AccessToken, ""); res.Code != http.StatusUnauthorized {
		t.Fatalf("the access token survived reuse = %d %s", res.Code, res.Body)
	}

	h.Clock.Advance(h.Limits.ResendCooldown)
	other := h.SignIn(t, phone)
	if res := h.Do(t, http.MethodPost, "/v1/auth/logout", other.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("another device's session was revoked too: %d %s", res.Code, res.Body)
	}
}

func refresh2(t *testing.T, h *authtest.Harness, token string) authtest.Session {
	t.Helper()
	res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+token+`"}`)
	if res.Code != http.StatusOK {
		t.Fatalf("refresh = %d %s", res.Code, res.Body)
	}
	var s authtest.Session
	res.Decode(t, &s)
	return s
}

func TestAccessAndRefreshExpiry(t *testing.T) {
	h := authtest.New(t)
	s := h.SignIn(t, phone)

	h.Clock.Advance(h.Limits.AccessTokenLifetime)
	if res := h.Do(t, http.MethodPost, "/v1/auth/logout", s.AccessToken, ""); res.Code != http.StatusUnauthorized {
		t.Fatalf("expired access token = %d", res.Code)
	}
	next := refresh2(t, h, s.RefreshToken)

	h.Clock.Advance(h.Limits.RefreshTokenLifetime)
	if res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+next.RefreshToken+`"}`); res.Code != http.StatusUnauthorized {
		t.Fatalf("expired refresh token = %d", res.Code)
	}
}

func TestLogoutEndsTheSession(t *testing.T) {
	h := authtest.New(t)
	s := h.SignIn(t, phone)

	if res := h.Do(t, http.MethodPost, "/v1/auth/logout", s.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("logout = %d %s", res.Code, res.Body)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/logout", s.AccessToken, ""); res.Code != http.StatusUnauthorized {
		t.Fatalf("access token after logout = %d", res.Code)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+s.RefreshToken+`"}`); res.Code != http.StatusUnauthorized {
		t.Fatalf("refresh after logout = %d", res.Code)
	}
}

func TestDeleteAccountRemovesEverything(t *testing.T) {
	h := authtest.New(t)
	s := h.SignIn(t, phone)

	if res := h.Do(t, http.MethodDelete, "/v1/me", s.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("delete = %d %s", res.Code, res.Body)
	}
	for _, table := range []string{"patients", "token_families", "refresh_tokens", "access_tokens"} {
		var n int
		if err := h.Pool.QueryRow(t.Context(), "SELECT count(*) FROM "+table).Scan(&n); err != nil || n != 0 {
			t.Errorf("%s has %d rows, %v", table, n, err)
		}
	}
	var identifiable int
	if err := h.Pool.QueryRow(t.Context(), `SELECT count(*) FROM otp_challenges WHERE phone_e164 IS NOT NULL OR code_hmac IS NOT NULL OR consumed_at IS NULL`).Scan(&identifiable); err != nil || identifiable != 0 {
		t.Errorf("%d challenges still hold a phone number or code, %v", identifiable, err)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+s.RefreshToken+`"}`); res.Code != http.StatusUnauthorized {
		t.Fatalf("refresh after deletion = %d", res.Code)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", `{"phone":"`+phone+`"}`); res.Code != http.StatusTooManyRequests {
		t.Fatalf("deleting the account reset the resend cooldown: %d", res.Code)
	}

	h.Clock.Advance(h.Limits.ResendCooldown)
	again := h.SignIn(t, phone)
	if again.PatientID == s.PatientID {
		t.Error("signing in after deletion reused the deleted patient")
	}
}

func TestProtectedRoutesNeedAToken(t *testing.T) {
	h := authtest.New(t)
	for _, token := range []string{"", "not-a-token"} {
		res := h.Do(t, http.MethodDelete, "/v1/me", token, "")
		if res.Code != http.StatusUnauthorized || !strings.Contains(res.Body, `"code":"unauthorized"`) {
			t.Errorf("token %q = %d %s", token, res.Code, res.Body)
		}
	}
}

func TestMalformedRequests(t *testing.T) {
	h := authtest.New(t)
	for _, tc := range []struct{ path, body, code string }{
		{"/v1/auth/otp/request", `{"phone":"123"}`, "validation_failed"},
		{"/v1/auth/otp/request", `{"phone":"+201001234567","extra":1}`, "malformed_request"},
		{"/v1/auth/otp/request", `not json`, "malformed_request"},
		{"/v1/auth/otp/verify", `{"phone":"+201001234567","code":"12a456"}`, "validation_failed"},
		{"/v1/auth/refresh", `{"refresh_token":""}`, "validation_failed"},
	} {
		res := h.Do(t, http.MethodPost, tc.path, "", tc.body)
		if !strings.Contains(res.Body, `"code":"`+tc.code+`"`) {
			t.Errorf("%s %s = %d %s", tc.path, tc.body, res.Code, res.Body)
		}
	}
}
