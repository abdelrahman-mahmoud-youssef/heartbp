//go:build integration

package authtest

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/json/v2"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbtest"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/httpx"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Clock struct {
	mu  sync.Mutex
	now time.Time
}

func (c *Clock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *Clock) Advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.now = c.now.Add(d)
}

type logBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (b *logBuffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.Write(p)
}

func (b *logBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.buf.String()
}

type Harness struct {
	Pool    *pgxpool.Pool
	Mux     *http.ServeMux
	Handler http.Handler
	Auth    *auth.Handler
	Service *auth.Service
	Clock   *Clock
	Limits  config.AuthLimits
	Key     []byte
	logs    *logBuffer
}

func (h *Harness) Logs() string { return h.logs.String() }

func New(t *testing.T) *Harness {
	t.Helper()
	return NewWithLimits(t, config.DefaultAuthLimits())
}

func NewWithLimits(t *testing.T, limits config.AuthLimits) *Harness {
	t.Helper()
	pool := dbtest.NewPool(t)
	logs := &logBuffer{}
	logger := slog.New(slog.NewJSONHandler(logs, nil))
	clock := &Clock{now: time.Now()}
	key := bytes.Repeat([]byte{7}, 32)

	mux := http.NewServeMux()
	service := auth.NewService(pool, limits, key, clock.Now)
	handler := auth.NewHandler(service, httpx.ClientIP(""), logger)
	handler.Register(mux)
	return &Harness{Pool: pool, Mux: mux, Handler: httpx.NewHandler(mux, logger), Auth: handler, Service: service, Clock: clock, Limits: limits, Key: key, logs: logs}
}

type Response struct {
	Code   int
	Header http.Header
	Body   string
}

func (r Response) Decode(t *testing.T, v any) {
	t.Helper()
	if err := json.Unmarshal([]byte(r.Body), v); err != nil {
		t.Fatalf("decode %q: %v", r.Body, err)
	}
}

func (h *Harness) Do(t *testing.T, method, path, token, body string) Response {
	t.Helper()
	return h.DoFrom(t, "203.0.113.9:4000", method, path, token, body)
}

func (h *Harness) DoFrom(t *testing.T, remoteAddr, method, path, token, body string) Response {
	t.Helper()
	req := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
	req.RemoteAddr = remoteAddr
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	h.Handler.ServeHTTP(rec, req)
	return Response{Code: rec.Code, Header: rec.Header(), Body: rec.Body.String()}
}

type Session struct {
	PatientID        string    `json:"patient_id"`
	AccessToken      string    `json:"access_token"`
	AccessExpiresAt  time.Time `json:"access_expires_at"`
	RefreshToken     string    `json:"refresh_token"`
	RefreshExpiresAt time.Time `json:"refresh_expires_at"`
}

func NewDeviceSecret() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func (h *Harness) Register(t *testing.T, secret string) Session {
	t.Helper()
	res := h.Do(t, http.MethodPost, "/v1/auth/device/register", "", `{"device_secret":"`+secret+`"}`)
	if res.Code != http.StatusOK {
		t.Fatalf("register = %d %s", res.Code, res.Body)
	}
	var s Session
	res.Decode(t, &s)
	return s
}

// A patient on a device of its own, for tests that only need a signed-in patient.
func (h *Harness) NewPatient(t *testing.T) Session {
	t.Helper()
	return h.Register(t, NewDeviceSecret())
}

func (h *Harness) IssueLinkCode(t *testing.T, accessToken string) string {
	t.Helper()
	res := h.Do(t, http.MethodPost, "/v1/link-codes", accessToken, "")
	if res.Code != http.StatusCreated {
		t.Fatalf("issue link code = %d %s", res.Code, res.Body)
	}
	var out struct {
		Code string `json:"code"`
	}
	res.Decode(t, &out)
	return out.Code
}

func (h *Harness) LinkWith(t *testing.T, code, secret string) Response {
	t.Helper()
	return h.Do(t, http.MethodPost, "/v1/auth/link", "", `{"code":"`+code+`","device_secret":"`+secret+`","kind":"web"}`)
}

// A second device of the patient, linked with a fresh code.
func (h *Harness) LinkDevice(t *testing.T, accessToken string) Session {
	t.Helper()
	res := h.LinkWith(t, h.IssueLinkCode(t, accessToken), NewDeviceSecret())
	if res.Code != http.StatusOK {
		t.Fatalf("link = %d %s", res.Code, res.Body)
	}
	var s Session
	res.Decode(t, &s)
	return s
}
