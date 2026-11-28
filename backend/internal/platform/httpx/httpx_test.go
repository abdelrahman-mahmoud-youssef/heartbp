package httpx

import (
	"bytes"
	"encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/logging"
)

func newTestHandler(t *testing.T, logs *bytes.Buffer) http.Handler {
	t.Helper()
	logger := logging.New(logs)
	mux := http.NewServeMux()
	mux.Handle("GET /ok", Handle(logger, func(w http.ResponseWriter, _ *http.Request) error {
		return JSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}))
	mux.Handle("POST /validation", Handle(logger, func(http.ResponseWriter, *http.Request) error {
		return &Error{
			Status:  http.StatusUnprocessableEntity,
			Code:    "reading_implausible",
			Message: "systolic must be greater than diastolic",
			Fields:  map[string]string{"systolic_mmhg": "not_above_diastolic"},
		}
	}))
	mux.Handle("GET /unexpected", Handle(logger, func(http.ResponseWriter, *http.Request) error {
		return errors.New("query readings: connection reset")
	}))
	mux.Handle("GET /panic", Handle(logger, func(http.ResponseWriter, *http.Request) error {
		panic("boom")
	}))
	mux.Handle("GET /pg", Handle(logger, func(http.ResponseWriter, *http.Request) error {
		return fmt.Errorf("insert reading: %w", &pgconn.PgError{
			Code:           "22P02",
			Message:        `invalid input syntax for type integer: "150"`,
			ConstraintName: "readings_pkey",
		})
	}))
	mux.Handle("GET /partial", Handle(logger, func(w http.ResponseWriter, _ *http.Request) error {
		_, _ = w.Write([]byte("partial"))
		return errors.New("render readings: write failed")
	}))
	mux.Handle("GET /stream", Handle(logger, func(w http.ResponseWriter, _ *http.Request) error {
		rc := http.NewResponseController(w)
		if err := rc.SetWriteDeadline(time.Time{}); err != nil {
			return fmt.Errorf("clear write deadline: %w", err)
		}
		w.Header().Set("Content-Type", "text/event-stream")
		if _, err := w.Write([]byte("data: ping\n\n")); err != nil {
			return fmt.Errorf("write event: %w", err)
		}
		return rc.Flush()
	}))
	return NewHandler(mux, logger)
}

func TestPostgresErrorLogsCodesOnly(t *testing.T) {
	var logs bytes.Buffer

	newTestHandler(t, &logs).ServeHTTP(httptest.NewRecorder(), httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/pg", nil))

	if strings.Contains(logs.String(), "150") || strings.Contains(logs.String(), "invalid input") {
		t.Errorf("logs contain the Postgres message: %s", logs.String())
	}
	if !strings.Contains(logs.String(), `"sqlstate":"22P02"`) || !strings.Contains(logs.String(), `"constraint":"readings_pkey"`) {
		t.Errorf("logs lack sqlstate and constraint: %s", logs.String())
	}
}

func TestErrorAfterPartialResponseAborts(t *testing.T) {
	var logs bytes.Buffer
	srv := httptest.NewServer(newTestHandler(t, &logs))

	req, _ := http.NewRequestWithContext(t.Context(), http.MethodGet, srv.URL+"/partial", nil)
	resp, err := srv.Client().Do(req)
	var body []byte
	if err == nil {
		body, err = io.ReadAll(resp.Body)
		_ = resp.Body.Close()
	}
	// Close waits for the handler, so the request log is written before logs is read.
	srv.Close()

	if err == nil {
		t.Errorf("response completed normally with body %q, want an aborted response", body)
	}
	if bytes.Contains(body, []byte(`"error"`)) {
		t.Errorf("error JSON appended to a started response: %q", body)
	}
	if !strings.Contains(logs.String(), "error after response started") {
		t.Errorf("logs lack the abort: %s", logs.String())
	}
}

func TestStreamingThroughMiddleware(t *testing.T) {
	var logs bytes.Buffer
	srv := httptest.NewServer(newTestHandler(t, &logs))
	t.Cleanup(srv.Close)

	req, _ := http.NewRequestWithContext(t.Context(), http.MethodGet, srv.URL+"/stream", nil)
	resp, err := srv.Client().Do(req)
	if err != nil {
		t.Fatalf("GET /stream: %v", err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("read body: %v", err)
	}
	if resp.StatusCode != http.StatusOK || string(body) != "data: ping\n\n" {
		t.Errorf("GET /stream = %d %q", resp.StatusCode, body)
	}
}

func TestErrorShape(t *testing.T) {
	tests := []struct {
		name       string
		method     string
		path       string
		wantStatus int
		wantError  errorPayload
		wantAllow  string
	}{
		{
			name:       "api error",
			method:     http.MethodPost,
			path:       "/validation",
			wantStatus: http.StatusUnprocessableEntity,
			wantError: errorPayload{
				Code:    "reading_implausible",
				Message: "systolic must be greater than diastolic",
				Fields:  map[string]string{"systolic_mmhg": "not_above_diastolic"},
			},
		},
		{
			name:       "unmapped error",
			method:     http.MethodGet,
			path:       "/unexpected",
			wantStatus: http.StatusInternalServerError,
			wantError:  errorPayload{Code: "internal", Message: "internal server error"},
		},
		{
			name:       "panic",
			method:     http.MethodGet,
			path:       "/panic",
			wantStatus: http.StatusInternalServerError,
			wantError:  errorPayload{Code: "internal", Message: "internal server error"},
		},
		{
			name:       "unknown route",
			method:     http.MethodGet,
			path:       "/nope",
			wantStatus: http.StatusNotFound,
			wantError:  errorPayload{Code: "not_found", Message: "not found"},
		},
		{
			name:       "wrong method",
			method:     http.MethodDelete,
			path:       "/ok",
			wantStatus: http.StatusMethodNotAllowed,
			wantError:  errorPayload{Code: "method_not_allowed", Message: "method not allowed"},
			wantAllow:  "GET, HEAD",
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			var logs bytes.Buffer
			rec := httptest.NewRecorder()

			newTestHandler(t, &logs).ServeHTTP(rec, httptest.NewRequestWithContext(t.Context(), tc.method, tc.path, nil))

			if rec.Code != tc.wantStatus {
				t.Errorf("status = %d, want %d", rec.Code, tc.wantStatus)
			}
			if got := rec.Header().Get("Content-Type"); got != "application/json" {
				t.Errorf("Content-Type = %q", got)
			}
			if got := rec.Header().Get("Allow"); got != tc.wantAllow {
				t.Errorf("Allow = %q, want %q", got, tc.wantAllow)
			}
			var body errorBody
			if err := json.Unmarshal(rec.Body.Bytes(), &body, json.RejectUnknownMembers(true)); err != nil {
				t.Fatalf("decode body %q: %v", rec.Body, err)
			}
			requestID := rec.Header().Get("X-Request-ID")
			if requestID == "" || body.Error.RequestID != requestID {
				t.Errorf("request_id = %q, X-Request-ID = %q", body.Error.RequestID, requestID)
			}
			body.Error.RequestID = ""
			if !equalPayload(body.Error, tc.wantError) {
				t.Errorf("error = %+v, want %+v", body.Error, tc.wantError)
			}
		})
	}
}

func equalPayload(a, b errorPayload) bool {
	return a.Code == b.Code && a.Message == b.Message && a.RequestID == b.RequestID && maps.Equal(a.Fields, b.Fields)
}

func TestRequestLog(t *testing.T) {
	var logs bytes.Buffer
	rec := httptest.NewRecorder()

	newTestHandler(t, &logs).ServeHTTP(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/ok?systolic=150", nil))

	var entry struct {
		Msg       string `json:"msg"`
		Method    string `json:"method"`
		Route     string `json:"route"`
		Status    int    `json:"status"`
		RequestID string `json:"request_id"`
	}
	line := strings.TrimSpace(logs.String())
	if err := json.Unmarshal([]byte(line), &entry); err != nil {
		t.Fatalf("decode log line %q: %v", line, err)
	}
	if entry.Msg != "request" || entry.Method != http.MethodGet || entry.Route != "GET /ok" || entry.Status != http.StatusOK {
		t.Errorf("log entry = %+v", entry)
	}
	if entry.RequestID != rec.Header().Get("X-Request-ID") {
		t.Errorf("request_id = %q, want %q", entry.RequestID, rec.Header().Get("X-Request-ID"))
	}
	if strings.Contains(line, "systolic") {
		t.Errorf("log line leaks the query string: %s", line)
	}
}

func TestPanicLogHasNoPanicValue(t *testing.T) {
	var logs bytes.Buffer

	newTestHandler(t, &logs).ServeHTTP(httptest.NewRecorder(), httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/panic", nil))

	if strings.Contains(logs.String(), "boom") {
		t.Errorf("logs contain the panic value: %s", logs.String())
	}
	if !strings.Contains(logs.String(), `"panic_type":"string"`) {
		t.Errorf("logs lack the panic type: %s", logs.String())
	}
}

func TestAbortHandlerPanicPropagates(t *testing.T) {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /abort", func(http.ResponseWriter, *http.Request) { panic(http.ErrAbortHandler) })
	h := NewHandler(mux, slog.New(slog.DiscardHandler))

	defer func() {
		if err, _ := recover().(error); !errors.Is(err, http.ErrAbortHandler) {
			t.Errorf("recovered %v, want http.ErrAbortHandler", err)
		}
	}()
	h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/abort", nil))
}

func TestClientIP(t *testing.T) {
	const proxy = "100.64.0.3:41000"
	tests := []struct {
		name    string
		trusted string
		realIP  []string
		forward []string
		remote  string
		want    string
	}{
		{name: "behind the proxy, its header is the client", trusted: "X-Real-IP", realIP: []string{"203.0.113.9"}, remote: proxy, want: "203.0.113.9"},
		{name: "IPv6 client behind the proxy", trusted: "X-Real-IP", realIP: []string{"2001:db8::7"}, remote: proxy, want: "2001:db8::7"},
		{name: "IPv4-mapped address is the IPv4 client", trusted: "X-Real-IP", realIP: []string{"::ffff:203.0.113.9"}, remote: proxy, want: "203.0.113.9"},
		{name: "X-Forwarded-For is never read", trusted: "X-Real-IP", realIP: []string{"203.0.113.9"}, forward: []string{"1.2.3.4"}, remote: proxy, want: "203.0.113.9"},
		{name: "a second header line means tampering", trusted: "X-Real-IP", realIP: []string{"1.2.3.4", "203.0.113.9"}, remote: proxy, want: "100.64.0.3"},
		{name: "a list in the header means tampering", trusted: "X-Real-IP", realIP: []string{"1.2.3.4, 203.0.113.9"}, remote: proxy, want: "100.64.0.3"},
		{name: "not an address", trusted: "X-Real-IP", realIP: []string{"localhost"}, remote: proxy, want: "100.64.0.3"},
		{name: "header missing on a private-network request", trusted: "X-Real-IP", remote: "[fd12::5]:5000", want: "fd12::5"},
		{name: "no trusted proxy: a client's header is ignored", realIP: []string{"1.2.3.4"}, forward: []string{"1.2.3.4"}, remote: "198.51.100.7:4000", want: "198.51.100.7"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", nil)
			r.RemoteAddr = tc.remote
			for _, v := range tc.realIP {
				r.Header.Add("X-Real-IP", v)
			}
			for _, v := range tc.forward {
				r.Header.Add("X-Forwarded-For", v)
			}
			if got := ClientIP(tc.trusted)(r); got != tc.want {
				t.Errorf("ClientIP = %q, want %q", got, tc.want)
			}
		})
	}
}
