package auth

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"
)

func TestMatchRedirect(t *testing.T) {
	registered := []string{"https://claude.ai/api/mcp/auth_callback", "http://127.0.0.1/callback"}
	tests := []struct {
		got  string
		want bool
	}{
		{"https://claude.ai/api/mcp/auth_callback", true},
		{"https://claude.ai/api/mcp/auth_callback/", false},
		{"https://claude.ai/api/mcp/auth_callback?x=1", false},
		{"https://evil.example/api/mcp/auth_callback", false},
		{"http://127.0.0.1:53111/callback", true},
		{"http://127.0.0.1:53111/other", false},
		{"http://localhost:53111/callback", false},
		{"https://127.0.0.1:53111/callback", false},
	}
	for _, tc := range tests {
		if got := matchRedirect(registered, tc.got); got != tc.want {
			t.Errorf("matchRedirect(%q) = %v, want %v", tc.got, got, tc.want)
		}
	}
}

func TestValidRedirect(t *testing.T) {
	for raw, want := range map[string]bool{
		"https://chatgpt.com/connector_platform_oauth_redirect": true,
		"http://localhost:3000/cb":                              true,
		"http://[::1]/cb":                                       true,
		"http://example.com/cb":                                 false,
		"https://example.com/cb#frag":                           false,
		"javascript:alert(1)":                                   false,
		"https://user@example.com/cb":                           false,
		"":                                                      false,
	} {
		if got := validRedirect(raw); got != want {
			t.Errorf("validRedirect(%q) = %v, want %v", raw, got, want)
		}
	}
}

func TestPKCE(t *testing.T) {
	verifier := strings.Repeat("a", 43)
	sum := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(sum[:])
	if !pkceMatches(challenge, verifier) {
		t.Fatal("the right verifier must match")
	}
	for _, v := range []string{strings.Repeat("b", 43), strings.Repeat("a", 42), strings.Repeat("a", 129), strings.Repeat("a", 42) + "!"} {
		if pkceMatches(challenge, v) {
			t.Fatalf("%q must not match", v)
		}
	}
}

func TestCleanName(t *testing.T) {
	if got := cleanName("  Claude\u202e\n  Desktop\t"); got != "Claude Desktop" {
		t.Fatalf("cleanName = %q", got)
	}
	if got := []rune(cleanName(strings.Repeat("ع", 300))); len(got) != maxClientName {
		t.Fatalf("length = %d", len(got))
	}
}

func metadataServer(t *testing.T, body func(url string) string) (*httptest.Server, *MetadataFetcher) {
	t.Helper()
	var url string
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(body(url)))
	}))
	t.Cleanup(srv.Close)
	url = srv.URL + "/oauth/client.json"
	f := newMetadataFetcher(time.Now, func(netip.Addr) bool { return true })
	f.http.Transport.(*http.Transport).TLSClientConfig = srv.Client().Transport.(*http.Transport).TLSClientConfig
	return srv, f
}

func TestMetadataFetcher(t *testing.T) {
	srv, f := metadataServer(t, func(url string) string {
		return `{"client_id":"` + url + `","client_name":"Claude","redirect_uris":["https://claude.ai/api/mcp/auth_callback"]}`
	})
	client, err := f.Fetch(context.Background(), srv.URL+"/oauth/client.json")
	if err != nil || client.Name != "Claude" || len(client.RedirectURIs) != 1 {
		t.Fatalf("fetch = %+v, %v", client, err)
	}

	srv, f = metadataServer(t, func(string) string {
		return `{"client_id":"https://someone-else.example/client.json","redirect_uris":["https://claude.ai/cb"]}`
	})
	if _, err := f.Fetch(context.Background(), srv.URL+"/oauth/client.json"); err == nil {
		t.Fatal("a document naming another client id must be refused")
	}

	srv, f = metadataServer(t, func(url string) string {
		return `{"client_id":"` + url + `","redirect_uris":["http://evil.example/cb"]}`
	})
	if _, err := f.Fetch(context.Background(), srv.URL+"/oauth/client.json"); err == nil {
		t.Fatal("an http redirect to a public host must be refused")
	}

	public := NewMetadataFetcher(time.Now)
	for _, id := range []string{srv.URL + "/oauth/client.json", "http://example.com/client.json", "https://example.com/"} {
		if _, err := public.Fetch(context.Background(), id); err == nil {
			t.Fatalf("%s must be refused", id)
		}
	}
}

func TestPublicAddress(t *testing.T) {
	for raw, want := range map[string]bool{
		"8.8.8.8": true, "2606:4700::1111": true,
		"127.0.0.1": false, "10.0.0.5": false, "192.168.1.1": false, "169.254.169.254": false,
		"::1": false, "fd00::1": false, "fe80::1": false, "0.0.0.0": false, "::ffff:127.0.0.1": false,
	} {
		if got := publicAddress(netip.MustParseAddr(raw)); got != want {
			t.Errorf("publicAddress(%s) = %v, want %v", raw, got, want)
		}
	}
}
