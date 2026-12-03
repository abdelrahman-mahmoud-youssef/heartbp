//go:build integration

package auth_test

import (
	"context"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/riverqueue/river"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth/authtest"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbtest"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/jobs"
)

func sessionBody(patientID, secret string) string {
	return `{"patient_id":"` + patientID + `","device_secret":"` + secret + `"}`
}

func TestRegisterCreatesAnAccountForTheDevice(t *testing.T) {
	h := authtest.New(t)
	secret := authtest.NewDeviceSecret()

	first := h.Register(t, secret)
	if first.PatientID == "" || first.AccessToken == "" || first.RefreshToken == "" {
		t.Fatalf("session = %+v", first)
	}
	if got := first.AccessExpiresAt.Sub(h.Clock.Now().Truncate(time.Microsecond)); got != h.Limits.AccessTokenLifetime {
		t.Errorf("access lifetime = %v", got)
	}

	again := h.Register(t, secret)
	if again.PatientID != first.PatientID {
		t.Errorf("registering the same secret again made a new patient: %s, %s", first.PatientID, again.PatientID)
	}
	if again.RefreshToken == first.RefreshToken {
		t.Error("registering again returned the same refresh token")
	}
	if other := h.NewPatient(t); other.PatientID == first.PatientID {
		t.Error("two devices share a patient")
	}

	var stored []byte
	if err := h.Pool.QueryRow(t.Context(), `SELECT secret_hash FROM devices WHERE patient_id = $1::uuid`, first.PatientID).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if len(stored) != 32 || strings.Contains(string(stored), secret) {
		t.Errorf("stored hash has %d bytes", len(stored))
	}
}

func TestSessionWithTheDeviceSecret(t *testing.T) {
	h := authtest.New(t)
	secret := authtest.NewDeviceSecret()
	registered := h.Register(t, secret)

	res := h.Do(t, http.MethodPost, "/v1/auth/device/session", "", sessionBody(registered.PatientID, secret))
	if res.Code != http.StatusOK {
		t.Fatalf("session = %d %s", res.Code, res.Body)
	}
	var s authtest.Session
	res.Decode(t, &s)
	if s.PatientID != registered.PatientID || s.AccessToken == registered.AccessToken || s.RefreshToken == registered.RefreshToken {
		t.Fatalf("session = %+v", s)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/logout", registered.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("the registered session was ended by the new one: %d", res.Code)
	}
	if next := refresh2(t, h, s.RefreshToken); next.PatientID != registered.PatientID {
		t.Errorf("refresh after the session call = %+v", next)
	}
}

func TestSessionRejectsAWrongSecretAndAnUnknownAccount(t *testing.T) {
	h := authtest.New(t)
	secret := authtest.NewDeviceSecret()
	registered := h.Register(t, secret)
	other := h.NewPatient(t)

	for name, body := range map[string]string{
		"wrong secret":        sessionBody(registered.PatientID, authtest.NewDeviceSecret()),
		"another device's id": sessionBody(other.PatientID, secret),
		"unknown account":     sessionBody("0193a3f1-0000-7000-8000-000000000000", secret),
	} {
		res := h.Do(t, http.MethodPost, "/v1/auth/device/session", "", body)
		if res.Code != http.StatusUnauthorized || !strings.Contains(res.Body, `"code":"device_unknown"`) || strings.Contains(res.Body, "access_token") {
			t.Errorf("%s = %d %s", name, res.Code, res.Body)
		}
	}
}

func TestSessionAfterTheRefreshTokenExpired(t *testing.T) {
	h := authtest.New(t)
	secret := authtest.NewDeviceSecret()
	registered := h.Register(t, secret)

	h.Clock.Advance(h.Limits.RefreshTokenLifetime + 90*24*time.Hour)
	if res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+registered.RefreshToken+`"}`); res.Code != http.StatusUnauthorized || !strings.Contains(res.Body, `"refresh_invalid"`) {
		t.Fatalf("expired refresh = %d %s", res.Code, res.Body)
	}
	res := h.Do(t, http.MethodPost, "/v1/auth/device/session", "", sessionBody(registered.PatientID, secret))
	if res.Code != http.StatusOK {
		t.Fatalf("session after months away = %d %s", res.Code, res.Body)
	}
	var s authtest.Session
	res.Decode(t, &s)
	if s.PatientID != registered.PatientID {
		t.Fatalf("the session call returned another patient: %s", s.PatientID)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/logout", s.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("the new access token = %d", res.Code)
	}
}

func TestRegisterAndSessionAreLimitedPerIP(t *testing.T) {
	limits := config.DefaultAuthLimits()
	limits.RegisterIPMaxRequests, limits.SessionIPMaxRequests = 2, 3
	h := authtest.NewWithLimits(t, limits)
	secret := authtest.NewDeviceSecret()
	registered := h.Register(t, secret)
	h.NewPatient(t)

	res := h.Do(t, http.MethodPost, "/v1/auth/device/register", "", `{"device_secret":"`+authtest.NewDeviceSecret()+`"}`)
	if res.Code != http.StatusTooManyRequests || !strings.Contains(res.Body, `"code":"rate_limited"`) || res.Header.Get("Retry-After") != "3600" {
		t.Fatalf("register over the limit = %d %s %v", res.Code, res.Body, res.Header)
	}
	if res := h.DoFrom(t, "198.51.100.7:4000", http.MethodPost, "/v1/auth/device/register", "", `{"device_secret":"`+authtest.NewDeviceSecret()+`"}`); res.Code != http.StatusOK {
		t.Fatalf("register from another IP = %d %s", res.Code, res.Body)
	}

	wrong := sessionBody(registered.PatientID, authtest.NewDeviceSecret())
	right := sessionBody(registered.PatientID, secret)
	for i, body := range []string{wrong, wrong, right} {
		if res := h.Do(t, http.MethodPost, "/v1/auth/device/session", "", body); res.Code == http.StatusTooManyRequests {
			t.Fatalf("session %d was limited by the register count: %s", i, res.Body)
		}
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/device/session", "", right); res.Code != http.StatusTooManyRequests {
		t.Fatalf("session over the limit, wrong secrets counted = %d %s", res.Code, res.Body)
	}

	h.Clock.Advance(limits.IPWindow)
	if res := h.Do(t, http.MethodPost, "/v1/auth/device/session", "", right); res.Code != http.StatusOK {
		t.Fatalf("session after the window = %d %s", res.Code, res.Body)
	}
}

func TestConcurrentRegistersCannotExceedTheIPLimit(t *testing.T) {
	limits := config.DefaultAuthLimits()
	limits.RegisterIPMaxRequests = 20
	h := authtest.NewWithLimits(t, limits)
	total := limits.RegisterIPMaxRequests + 10
	codes := make(chan int, total)
	var wg sync.WaitGroup
	for range total {
		wg.Go(func() {
			codes <- h.Do(t, http.MethodPost, "/v1/auth/device/register", "", `{"device_secret":"`+authtest.NewDeviceSecret()+`"}`).Code
		})
	}
	wg.Wait()
	close(codes)
	accepted := 0
	for c := range codes {
		if c == http.StatusOK {
			accepted++
		}
	}
	if accepted != limits.RegisterIPMaxRequests {
		t.Errorf("%d of %d parallel registers accepted, want %d", accepted, total, limits.RegisterIPMaxRequests)
	}
}

func TestConcurrentRegistersOfOneSecretShareAnAccount(t *testing.T) {
	h := authtest.New(t)
	secret := authtest.NewDeviceSecret()
	ids := make(chan string, 4)
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() { ids <- h.Register(t, secret).PatientID })
	}
	wg.Wait()
	close(ids)
	first := <-ids
	for id := range ids {
		if id != first {
			t.Fatalf("one secret made two accounts: %s, %s", first, id)
		}
	}
}

func TestDeleteAccountRemovesEverything(t *testing.T) {
	h := authtest.New(t)
	secret := authtest.NewDeviceSecret()
	s := h.Register(t, secret)

	if res := h.Do(t, http.MethodDelete, "/v1/me", s.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("delete = %d %s", res.Code, res.Body)
	}
	for _, table := range []string{"patients", "token_families", "refresh_tokens", "access_tokens"} {
		var n int
		if err := h.Pool.QueryRow(t.Context(), "SELECT count(*) FROM "+table).Scan(&n); err != nil || n != 0 {
			t.Errorf("%s has %d rows, %v", table, n, err)
		}
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+s.RefreshToken+`"}`); res.Code != http.StatusUnauthorized {
		t.Fatalf("refresh after deletion = %d", res.Code)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/device/session", "", sessionBody(s.PatientID, secret)); res.Code != http.StatusUnauthorized {
		t.Fatalf("session after deletion = %d %s", res.Code, res.Body)
	}
	if again := h.Register(t, secret); again.PatientID == s.PatientID {
		t.Error("registering after deletion reused the deleted patient")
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
	secret := authtest.NewDeviceSecret()
	for _, tc := range []struct{ path, body, code string }{
		{"/v1/auth/device/register", `{"device_secret":""}`, "validation_failed"},
		{"/v1/auth/device/register", `{"device_secret":"` + secret[:42] + `"}`, "validation_failed"},
		{"/v1/auth/device/register", `{"device_secret":"` + secret + `="}`, "validation_failed"},
		{"/v1/auth/device/register", `{"device_secret":"` + strings.Repeat("+", 43) + `"}`, "validation_failed"},
		{"/v1/auth/device/register", `{"device_secret":"` + secret + `","phone":"+201001234567"}`, "malformed_request"},
		{"/v1/auth/device/register", `not json`, "malformed_request"},
		{"/v1/auth/device/session", `{"device_secret":"` + secret + `"}`, "validation_failed"},
		{"/v1/auth/device/session", `{"patient_id":"nope","device_secret":"` + secret + `"}`, "malformed_request"},
		{"/v1/auth/refresh", `{"refresh_token":""}`, "validation_failed"},
	} {
		res := h.Do(t, http.MethodPost, tc.path, "", tc.body)
		if !strings.Contains(res.Body, `"code":"`+tc.code+`"`) {
			t.Errorf("%s %s = %d %s", tc.path, tc.body, res.Code, res.Body)
		}
	}
}

func TestTheDeviceSecretNeverReachesTheLog(t *testing.T) {
	h := authtest.New(t)
	secret := authtest.NewDeviceSecret()
	s := h.Register(t, secret)
	h.Do(t, http.MethodPost, "/v1/auth/device/session", "", sessionBody(s.PatientID, secret))
	h.Do(t, http.MethodPost, "/v1/auth/device/session", "", sessionBody(s.PatientID, secret[:40]+"AAA"))
	h.Do(t, http.MethodPost, "/v1/auth/device/register", "", `{"device_secret":"`+secret+`x"}`)

	if logs := h.Logs(); strings.Contains(logs, secret[:20]) {
		t.Errorf("the log holds the device secret: %s", logs)
	}
}

func TestPurgeDeletesOldAttemptsAndSeeds(t *testing.T) {
	h := authtest.New(t)
	s := h.NewPatient(t)
	refresh2(t, h, s.RefreshToken)
	h.Clock.Advance(h.Limits.RefreshReuseGrace + time.Second)
	now := h.Clock.Now()
	for i, at := range []time.Time{now.Add(-h.Limits.IPWindow - time.Minute), now.Add(-h.Limits.IPWindow + time.Minute)} {
		if _, err := h.Pool.Exec(t.Context(), `INSERT INTO auth_attempts (kind, ip_hash, created_at) VALUES ('register', $1, $2)`, []byte{byte(i)}, at); err != nil {
			t.Fatal(err)
		}
	}

	worker := auth.NewPurgeWorker(h.Pool, h.Limits, h.Clock.Now, slog.New(slog.DiscardHandler))
	if err := worker.Work(t.Context(), &river.Job[auth.PurgeSignInRecordsArgs]{}); err != nil {
		t.Fatal(err)
	}

	var seeds, old, recent int
	if err := h.Pool.QueryRow(t.Context(), `SELECT count(*) FROM refresh_tokens WHERE successor_seed IS NOT NULL`).Scan(&seeds); err != nil || seeds != 0 {
		t.Errorf("successor seeds left after the grace window: %d, %v", seeds, err)
	}
	if err := h.Pool.QueryRow(t.Context(), `SELECT count(*) FILTER (WHERE created_at < $1), count(*) FILTER (WHERE created_at >= $1) FROM auth_attempts`, now.Add(-h.Limits.IPWindow)).Scan(&old, &recent); err != nil {
		t.Fatal(err)
	}
	if old != 0 || recent != 2 {
		t.Errorf("attempts outside the window = %d, inside = %d; want 0, and 2 counting this test's register", old, recent)
	}
}

func TestRefreshRotatesAndReuseRevokesTheFamily(t *testing.T) {
	h := authtest.New(t)
	secret := authtest.NewDeviceSecret()
	s := h.Register(t, secret)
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
	h.Clock.Advance(h.Limits.RefreshReuseGrace + time.Second)
	if res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+a.RefreshToken+`"}`); res.Code != http.StatusUnauthorized || !strings.Contains(res.Body, `"refresh_invalid"`) {
		t.Fatalf("reused refresh token = %d %s", res.Code, res.Body)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+b.RefreshToken+`"}`); res.Code != http.StatusUnauthorized {
		t.Fatalf("the newest refresh token survived reuse = %d %s", res.Code, res.Body)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/logout", b.AccessToken, ""); res.Code != http.StatusUnauthorized {
		t.Fatalf("the access token survived reuse = %d %s", res.Code, res.Body)
	}

	other := h.Register(t, secret)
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
	s := h.NewPatient(t)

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
	s := h.NewPatient(t)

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

func TestRefreshRetryInsideTheGraceWindowReturnsTheSamePair(t *testing.T) {
	h := authtest.New(t)
	s := h.NewPatient(t)

	first := refresh2(t, h, s.RefreshToken)
	h.Clock.Advance(h.Limits.RefreshReuseGrace)
	retry := refresh2(t, h, s.RefreshToken)

	if retry != first {
		t.Fatalf("retry returned a different pair:\n first %+v\n retry %+v", first, retry)
	}
	h.Mux.Handle("GET /test/authorized", h.Auth.Require(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	})))
	if res := h.Do(t, http.MethodGet, "/test/authorized", retry.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("the replayed access token = %d", res.Code)
	}
	if next := refresh2(t, h, first.RefreshToken); next.RefreshToken == first.RefreshToken {
		t.Fatal("the replayed refresh token did not rotate")
	}
}

func TestRefreshReuseAfterTheGraceWindowRevokesTheFamily(t *testing.T) {
	h := authtest.New(t)
	s := h.NewPatient(t)
	next := refresh2(t, h, s.RefreshToken)

	h.Clock.Advance(h.Limits.RefreshReuseGrace + time.Second)
	if res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+s.RefreshToken+`"}`); res.Code != http.StatusUnauthorized {
		t.Fatalf("reuse after the window = %d %s", res.Code, res.Body)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+next.RefreshToken+`"}`); res.Code != http.StatusUnauthorized {
		t.Fatalf("the successor survived the reuse = %d", res.Code)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/logout", next.AccessToken, ""); res.Code != http.StatusUnauthorized {
		t.Fatalf("the successor access token survived the reuse = %d", res.Code)
	}
}

func TestAnInWindowRetryLeavesLaterTokensInTheChainValid(t *testing.T) {
	h := authtest.New(t)
	a := h.NewPatient(t)
	b := refresh2(t, h, a.RefreshToken)
	c := refresh2(t, h, b.RefreshToken)

	res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+a.RefreshToken+`"}`)
	if res.Code != http.StatusUnauthorized {
		t.Fatalf("a stale retry handed out an already-rotated pair: %d %s", res.Code, res.Body)
	}
	if d := refresh2(t, h, c.RefreshToken); d.PatientID != a.PatientID {
		t.Fatalf("the third token stopped working: %+v", d)
	}
}

func TestConcurrentRetriesAllGetTheSamePair(t *testing.T) {
	h := authtest.New(t)
	s := h.NewPatient(t)

	results := make(chan authtest.Response, 4)
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			results <- h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+s.RefreshToken+`"}`)
		})
	}
	wg.Wait()
	close(results)
	var bodies []string
	for res := range results {
		if res.Code != http.StatusOK {
			t.Fatalf("concurrent retry = %d %s", res.Code, res.Body)
		}
		bodies = append(bodies, res.Body)
	}
	for _, body := range bodies[1:] {
		if body != bodies[0] {
			t.Fatalf("concurrent retries returned different pairs:\n%s\n%s", bodies[0], body)
		}
	}
}

func TestARetryAfterLogoutReturnsNothing(t *testing.T) {
	h := authtest.New(t)
	s := h.NewPatient(t)
	next := refresh2(t, h, s.RefreshToken)
	if res := h.Do(t, http.MethodPost, "/v1/auth/logout", next.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("logout = %d", res.Code)
	}

	res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+s.RefreshToken+`"}`)
	if res.Code != http.StatusUnauthorized || strings.Contains(res.Body, "access_token") {
		t.Fatalf("retry after logout = %d %s", res.Code, res.Body)
	}
}

// A database of its own: only River's elected leader schedules periodic jobs.
func TestPurgeRunsAsAPeriodicJobOnStart(t *testing.T) {
	pool := dbtest.NewPool(t)
	workers := river.NewWorkers()
	river.AddWorker(workers, auth.NewPurgeWorker(pool, config.DefaultAuthLimits(), time.Now, slog.New(slog.DiscardHandler)))
	client, err := jobs.New(pool, slog.New(slog.DiscardHandler), workers, auth.PeriodicJobs())
	if err != nil {
		t.Fatal(err)
	}
	if err := client.Start(t.Context()); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = client.Stop(context.Background()) })

	deadline := time.Now().Add(30 * time.Second)
	for {
		var state string
		err := pool.QueryRow(t.Context(), `SELECT state FROM river_job WHERE kind = 'auth.purge_sign_in_records' ORDER BY id DESC LIMIT 1`).Scan(&state)
		if err == nil && state == "completed" {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("purge job state = %q, %v", state, err)
		}
		time.Sleep(100 * time.Millisecond)
	}
}
