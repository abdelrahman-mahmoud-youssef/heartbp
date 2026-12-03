//go:build integration

package auth_test

import (
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth/authtest"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
)

type deviceList struct {
	Devices []struct {
		ID         string    `json:"id"`
		Kind       *string   `json:"kind"`
		CreatedAt  time.Time `json:"created_at"`
		LastUsedAt time.Time `json:"last_used_at"`
		Current    bool      `json:"current"`
	} `json:"devices"`
}

func devices(t *testing.T, h *authtest.Harness, token string) deviceList {
	t.Helper()
	res := h.Do(t, http.MethodGet, "/v1/devices", token, "")
	if res.Code != http.StatusOK {
		t.Fatalf("list devices = %d %s", res.Code, res.Body)
	}
	var out deviceList
	res.Decode(t, &out)
	return out
}

func linkFails(t *testing.T, res authtest.Response) {
	t.Helper()
	if res.Code != http.StatusUnauthorized || !strings.Contains(res.Body, `"code":"link_code_invalid"`) || strings.Contains(res.Body, "access_token") {
		t.Fatalf("link = %d %s, want the generic link_code_invalid", res.Code, res.Body)
	}
}

// Same first half, so the guess reaches the stored code; a different last character.
func wrongGuess(code string) string {
	last := "0"
	if code[7] == '0' {
		last = "1"
	}
	return code[:7] + last
}

func TestALinkCodeAddsADeviceToTheAccount(t *testing.T) {
	h := authtest.New(t)
	phone := h.NewPatient(t)

	res := h.Do(t, http.MethodPost, "/v1/link-codes", phone.AccessToken, "")
	if res.Code != http.StatusCreated {
		t.Fatalf("issue = %d %s", res.Code, res.Body)
	}
	var issued struct {
		Code             string    `json:"code"`
		ExpiresAt        time.Time `json:"expires_at"`
		ExpiresInSeconds int       `json:"expires_in_seconds"`
	}
	res.Decode(t, &issued)
	if len(issued.Code) != 8 || strings.Trim(issued.Code, "0123456789ABCDEFGHJKMNPQRSTVWXYZ") != "" {
		t.Errorf("code has %d characters outside Crockford base32 or the wrong length", len(issued.Code))
	}
	if issued.ExpiresInSeconds != 600 || issued.ExpiresAt.Sub(h.Clock.Now()).Round(time.Second) != 10*time.Minute {
		t.Errorf("expiry = %v, %d s", issued.ExpiresAt, issued.ExpiresInSeconds)
	}

	typed := strings.ToLower(issued.Code[:4] + "-" + issued.Code[4:])
	res = h.LinkWith(t, typed, authtest.NewDeviceSecret())
	if res.Code != http.StatusOK {
		t.Fatalf("link = %d %s", res.Code, res.Body)
	}
	var web authtest.Session
	res.Decode(t, &web)
	if web.PatientID != phone.PatientID || web.AccessToken == phone.AccessToken {
		t.Fatalf("linked session = %+v", web)
	}

	list := devices(t, h, phone.AccessToken)
	if len(list.Devices) != 2 || !list.Devices[0].Current || list.Devices[1].Current || list.Devices[0].Kind != nil || *list.Devices[1].Kind != "web" {
		t.Fatalf("devices seen by the phone = %+v", list)
	}
	if fromWeb := devices(t, h, web.AccessToken); fromWeb.Devices[0].Current || !fromWeb.Devices[1].Current {
		t.Errorf("devices seen by the browser = %+v", fromWeb)
	}
}

func TestALinkCodeWorksOnceAndExpires(t *testing.T) {
	h := authtest.New(t)
	phone := h.NewPatient(t)

	code := h.IssueLinkCode(t, phone.AccessToken)
	if res := h.LinkWith(t, code, authtest.NewDeviceSecret()); res.Code != http.StatusOK {
		t.Fatalf("first use = %d %s", res.Code, res.Body)
	}
	linkFails(t, h.LinkWith(t, code, authtest.NewDeviceSecret()))

	late := h.IssueLinkCode(t, phone.AccessToken)
	h.Clock.Advance(10 * time.Minute)
	linkFails(t, h.LinkWith(t, late, authtest.NewDeviceSecret()))
}

func TestANewCodeReplacesTheUnusedOne(t *testing.T) {
	h := authtest.New(t)
	phone := h.NewPatient(t)

	first := h.IssueLinkCode(t, phone.AccessToken)
	second := h.IssueLinkCode(t, phone.AccessToken)

	linkFails(t, h.LinkWith(t, first, authtest.NewDeviceSecret()))
	if res := h.LinkWith(t, second, authtest.NewDeviceSecret()); res.Code != http.StatusOK {
		t.Fatalf("newest code = %d %s", res.Code, res.Body)
	}
}

func TestWrongGuessesLockTheCode(t *testing.T) {
	h := authtest.New(t)
	phone := h.NewPatient(t)

	code := h.IssueLinkCode(t, phone.AccessToken)
	for range h.Limits.LinkCodeMaxAttempts - 1 {
		linkFails(t, h.LinkWith(t, wrongGuess(code), authtest.NewDeviceSecret()))
	}
	if res := h.LinkWith(t, code, authtest.NewDeviceSecret()); res.Code != http.StatusOK {
		t.Fatalf("the right code after %d wrong tries = %d %s", h.Limits.LinkCodeMaxAttempts-1, res.Code, res.Body)
	}

	locked := h.IssueLinkCode(t, phone.AccessToken)
	for range h.Limits.LinkCodeMaxAttempts {
		linkFails(t, h.LinkWith(t, wrongGuess(locked), authtest.NewDeviceSecret()))
	}
	linkFails(t, h.LinkWith(t, locked, authtest.NewDeviceSecret()))
}

func TestLinkIsLimitedPerIP(t *testing.T) {
	limits := config.DefaultAuthLimits()
	limits.LinkIPMaxRequests = 2
	h := authtest.NewWithLimits(t, limits)
	phone := h.NewPatient(t)

	linkFails(t, h.LinkWith(t, "ABCDEFGH", authtest.NewDeviceSecret()))
	linkFails(t, h.LinkWith(t, "ABCDEFGH", authtest.NewDeviceSecret()))
	code := h.IssueLinkCode(t, phone.AccessToken)
	res := h.LinkWith(t, code, authtest.NewDeviceSecret())
	if res.Code != http.StatusTooManyRequests || res.Header.Get("Retry-After") == "" {
		t.Fatalf("over the limit = %d %s", res.Code, res.Body)
	}
	if res := h.DoFrom(t, "198.51.100.7:4000", http.MethodPost, "/v1/auth/link", "", `{"code":"`+code+`","device_secret":"`+authtest.NewDeviceSecret()+`"}`); res.Code != http.StatusOK {
		t.Fatalf("another IP = %d %s", res.Code, res.Body)
	}
}

func TestTwoDevicesLinkingWithOneCodeGetOneDevice(t *testing.T) {
	h := authtest.New(t)
	phone := h.NewPatient(t)
	code := h.IssueLinkCode(t, phone.AccessToken)

	codes := make(chan int, 4)
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() { codes <- h.LinkWith(t, code, authtest.NewDeviceSecret()).Code })
	}
	wg.Wait()
	close(codes)
	linked := 0
	for c := range codes {
		if c == http.StatusOK {
			linked++
		}
	}
	if linked != 1 {
		t.Fatalf("%d devices linked with one code", linked)
	}
	if n := len(devices(t, h, phone.AccessToken).Devices); n != 2 {
		t.Errorf("devices = %d, want 2", n)
	}
}

func TestRemovingADeviceEndsItsSessions(t *testing.T) {
	h := authtest.New(t)
	phone := h.NewPatient(t)
	webSecret := authtest.NewDeviceSecret()
	res := h.LinkWith(t, h.IssueLinkCode(t, phone.AccessToken), webSecret)
	var web authtest.Session
	res.Decode(t, &web)
	list := devices(t, h, phone.AccessToken)
	phoneID, webID := list.Devices[0].ID, list.Devices[1].ID

	if res := h.Do(t, http.MethodDelete, "/v1/devices/"+phoneID, phone.AccessToken, ""); res.Code != http.StatusConflict || !strings.Contains(res.Body, `"code":"current_device"`) {
		t.Fatalf("removing itself = %d %s", res.Code, res.Body)
	}
	other := h.NewPatient(t)
	if res := h.Do(t, http.MethodDelete, "/v1/devices/"+webID, other.AccessToken, ""); res.Code != http.StatusNotFound {
		t.Fatalf("another patient's device = %d %s", res.Code, res.Body)
	}
	if res := h.Do(t, http.MethodDelete, "/v1/devices/"+webID, phone.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("remove = %d %s", res.Code, res.Body)
	}

	if res := h.Do(t, http.MethodGet, "/v1/devices", web.AccessToken, ""); res.Code != http.StatusUnauthorized {
		t.Errorf("the removed device's access token = %d", res.Code)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/refresh", "", `{"refresh_token":"`+web.RefreshToken+`"}`); res.Code != http.StatusUnauthorized {
		t.Errorf("the removed device's refresh token = %d", res.Code)
	}
	if res := h.Do(t, http.MethodPost, "/v1/auth/device/session", "", sessionBody(web.PatientID, webSecret)); res.Code != http.StatusUnauthorized {
		t.Errorf("the removed device's secret = %d %s", res.Code, res.Body)
	}
	if n := len(devices(t, h, phone.AccessToken).Devices); n != 1 {
		t.Errorf("devices after removal = %d", n)
	}
}

func TestDeletingTheAccountRemovesEveryDevice(t *testing.T) {
	h := authtest.New(t)
	phone := h.NewPatient(t)
	h.LinkDevice(t, phone.AccessToken)
	h.IssueLinkCode(t, phone.AccessToken)

	if res := h.Do(t, http.MethodDelete, "/v1/me", phone.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("delete = %d %s", res.Code, res.Body)
	}
	for _, table := range []string{"patients", "devices", "link_codes", "token_families", "refresh_tokens", "access_tokens"} {
		var n int
		if err := h.Pool.QueryRow(t.Context(), "SELECT count(*) FROM "+table).Scan(&n); err != nil || n != 0 {
			t.Errorf("%s has %d rows, %v", table, n, err)
		}
	}
}

func TestLinkCodesNeverReachTheLogOrTheDatabase(t *testing.T) {
	h := authtest.New(t)
	phone := h.NewPatient(t)
	code := h.IssueLinkCode(t, phone.AccessToken)
	linkFails(t, h.LinkWith(t, wrongGuess(code), authtest.NewDeviceSecret()))

	if strings.Contains(h.Logs(), code) || strings.Contains(h.Logs(), code[:4]) {
		t.Errorf("the log holds the link code: %s", h.Logs())
	}
	var stored string
	if err := h.Pool.QueryRow(t.Context(), `SELECT encode(selector_hash, 'escape') || encode(code_hash, 'escape') FROM link_codes`).Scan(&stored); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(stored, code) || strings.Contains(stored, code[:4]) {
		t.Error("the database holds the link code")
	}
}

func TestMalformedLinkRequests(t *testing.T) {
	h := authtest.New(t)
	secret := authtest.NewDeviceSecret()
	for _, tc := range []struct{ path, body, code string }{
		{"/v1/auth/link", `{"code":"ABCD-EFGU","device_secret":"` + secret + `"}`, "validation_failed"},
		{"/v1/auth/link", `{"code":"ABCDEFG","device_secret":"` + secret + `"}`, "validation_failed"},
		{"/v1/auth/link", `{"code":"ABCDEFGH","device_secret":"` + secret + `","kind":"fridge"}`, "validation_failed"},
		{"/v1/auth/link", `{"code":"ABCDEFGH","device_secret":"short"}`, "validation_failed"},
		{"/v1/auth/device/register", `{"device_secret":"` + secret + `","kind":"tv"}`, "validation_failed"},
	} {
		res := h.Do(t, http.MethodPost, tc.path, "", tc.body)
		if !strings.Contains(res.Body, `"code":"`+tc.code+`"`) {
			t.Errorf("%s %s = %d %s", tc.path, tc.body, res.Code, res.Body)
		}
	}
}
