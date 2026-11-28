//go:build integration

package authtest

import (
	"bytes"
	"context"
	"encoding/json/v2"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbtest"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/httpx"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/jobs"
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

type console struct{ codes chan<- string }

var consoleCode = regexp.MustCompile(`development sign-in code: (\d{6})`)

func (c console) Write(p []byte) (int, error) {
	if m := consoleCode.FindSubmatch(p); m != nil {
		c.codes <- string(m[1])
	}
	return len(p), nil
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
	Clock   *Clock
	Limits  config.AuthLimits
	Key     []byte
	codes   <-chan string
	logs    *logBuffer
}

func (h *Harness) Logs() string { return h.logs.String() }

// The development sender's console output is read back, so tests exercise the real sender.
func New(t *testing.T) *Harness {
	t.Helper()
	return NewWithLimits(t, config.DefaultAuthLimits())
}

func NewWithLimits(t *testing.T, limits config.AuthLimits) *Harness {
	t.Helper()
	codes := make(chan string, 16)
	return build(t, auth.ConsoleSender{Out: console{codes}}, codes, limits)
}

// codes receives each code the sender delivers.
func NewWithSender(t *testing.T, sender auth.CodeSender, codes <-chan string) *Harness {
	t.Helper()
	return build(t, sender, codes, config.DefaultAuthLimits())
}

func build(t *testing.T, sender auth.CodeSender, codes <-chan string, limits config.AuthLimits) *Harness {
	t.Helper()
	pool := dbtest.NewPool(t)
	logs := &logBuffer{}
	logger := slog.New(slog.NewJSONHandler(logs, nil))
	clock := &Clock{now: time.Now()}
	key := bytes.Repeat([]byte{7}, 32)

	workers := river.NewWorkers()
	auth.RegisterWorkers(workers,
		auth.NewSendCodeWorker(pool, sender, limits, key, clock.Now),
		auth.NewPurgeWorker(pool, limits, clock.Now, logger),
	)
	client, err := jobs.New(pool, logger, workers, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := client.Start(context.WithoutCancel(t.Context())); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = client.Stop(ctx)
	})

	mux := http.NewServeMux()
	handler := auth.NewHandler(auth.NewService(pool, client, limits, key, clock.Now, logger), httpx.ClientIP(""), logger)
	handler.Register(mux)
	return &Harness{Pool: pool, Mux: mux, Handler: httpx.NewHandler(mux, logger), Auth: handler, Clock: clock, Limits: limits, Key: key, codes: codes, logs: logs}
}

func (h *Harness) Code(t *testing.T) string {
	t.Helper()
	select {
	case code := <-h.codes:
		return code
	case <-time.After(15 * time.Second):
		t.Fatal("no code was sent")
		return ""
	}
}

// Waits for the newest send-code job to reach state, and returns its attempt count.
func (h *Harness) WaitForSendJob(t *testing.T, state string) int {
	t.Helper()
	deadline := time.Now().Add(30 * time.Second)
	for {
		var got string
		var attempt int
		err := h.Pool.QueryRow(t.Context(), `SELECT state, attempt FROM river_job WHERE kind = 'auth.send_code' ORDER BY id DESC LIMIT 1`).Scan(&got, &attempt)
		if err == nil && got == state {
			return attempt
		}
		if time.Now().After(deadline) {
			t.Fatalf("send job state = %q, %v; want %q", got, err, state)
		}
		time.Sleep(50 * time.Millisecond)
	}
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
	req := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
	req.RemoteAddr = "203.0.113.9:4000"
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

func (h *Harness) SignIn(t *testing.T, phone string) Session {
	t.Helper()
	if res := h.Do(t, http.MethodPost, "/v1/auth/otp/request", "", `{"phone":"`+phone+`"}`); res.Code != http.StatusAccepted {
		t.Fatalf("request code = %d %s", res.Code, res.Body)
	}
	code := h.Code(t)
	res := h.Do(t, http.MethodPost, "/v1/auth/otp/verify", "", `{"phone":"`+phone+`","code":"`+code+`"}`)
	if res.Code != http.StatusOK {
		t.Fatalf("verify = %d %s", res.Code, res.Body)
	}
	var s Session
	res.Decode(t, &s)
	return s
}
