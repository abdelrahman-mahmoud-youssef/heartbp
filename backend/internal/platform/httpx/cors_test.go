package httpx

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCORS(t *testing.T) {
	next := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusTeapot) })
	handler := CORS([]string{"https://web.example.com"}, next)
	do := func(method, origin, requestMethod string) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(t.Context(), method, "/v1/devices", nil)
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		if requestMethod != "" {
			req.Header.Set("Access-Control-Request-Method", requestMethod)
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		return rec
	}

	pre := do(http.MethodOptions, "https://web.example.com", http.MethodPost)
	if pre.Code != http.StatusNoContent || pre.Header().Get("Access-Control-Allow-Origin") != "https://web.example.com" ||
		pre.Header().Get("Access-Control-Allow-Methods") != "GET, POST, DELETE" ||
		pre.Header().Get("Access-Control-Allow-Headers") != "Authorization, Content-Type, Accept-Language" {
		t.Errorf("allowed preflight = %d %v", pre.Code, pre.Header())
	}

	denied := do(http.MethodOptions, "https://evil.example.com", http.MethodPost)
	if denied.Code != http.StatusNoContent || denied.Header().Get("Access-Control-Allow-Origin") != "" || denied.Header().Get("Access-Control-Allow-Methods") != "" {
		t.Errorf("preflight from another origin = %d %v", denied.Code, denied.Header())
	}

	get := do(http.MethodGet, "https://web.example.com", "")
	if get.Code != http.StatusTeapot || get.Header().Get("Access-Control-Allow-Origin") != "https://web.example.com" || get.Header().Get("Vary") != "Origin" {
		t.Errorf("allowed request = %d %v", get.Code, get.Header())
	}
	for _, rec := range []*httptest.ResponseRecorder{pre, denied, get} {
		if rec.Header().Get("Access-Control-Allow-Credentials") != "" {
			t.Error("credentials mode must never be allowed")
		}
	}
	if other := do(http.MethodGet, "https://evil.example.com", ""); other.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Errorf("request from another origin got %v", other.Header())
	}
	if none := do(http.MethodGet, "", ""); none.Code != http.StatusTeapot {
		t.Errorf("request without an origin = %d", none.Code)
	}

	off := CORS(nil, next)
	rec := httptest.NewRecorder()
	req := httptest.NewRequestWithContext(t.Context(), http.MethodOptions, "/v1/devices", nil)
	req.Header.Set("Origin", "https://web.example.com")
	req.Header.Set("Access-Control-Request-Method", http.MethodPost)
	off.ServeHTTP(rec, req)
	if rec.Code != http.StatusTeapot || rec.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Errorf("with no origins configured = %d %v", rec.Code, rec.Header())
	}
}
