//go:build integration

package mcpserver_test

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json/v2"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/assistant"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth/authtest"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/mcpserver"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	medsync "github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/sync"
)

const (
	webURL   = "https://web.example"
	redirect = "https://claude.ai/api/mcp/auth_callback"
)

type env struct {
	*authtest.Harness
	t   *testing.T
	srv *httptest.Server
}

func newEnv(t *testing.T, limits config.AuthLimits) env {
	h := authtest.NewWithLimits(t, limits)
	srv := httptest.NewServer(h.Handler)
	t.Cleanup(srv.Close)
	logger := slog.New(slog.DiscardHandler)
	medsync.NewHandler(medsync.NewService(h.Pool, config.DefaultSyncLimits(), h.Clock.Now), h.Auth, logger).Register(h.Mux)
	clinical, err := assistant.LoadClinical()
	if err != nil {
		t.Fatal(err)
	}
	oauth := auth.NewOAuthServer(h.Service, srv.URL, webURL, auth.NewMetadataFetcher(time.Now))
	auth.NewOAuthHandler(oauth, h.Auth.Require, func(*http.Request) string { return "203.0.113.9" }, logger).Register(h.Mux)
	mcpserver.NewHandler(oauth, assistant.NewService(assistant.NewRepository(h.Pool), clinical, time.Now), logger).Register(h.Mux)
	return env{h, t, srv}
}

var noRedirects = &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func (e env) send(method, path, token, contentType, body string) (int, http.Header, string) {
	e.t.Helper()
	req, err := http.NewRequestWithContext(e.t.Context(), method, e.srv.URL+path, strings.NewReader(body))
	if err != nil {
		e.t.Fatal(err)
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	res, err := noRedirects.Do(req)
	if err != nil {
		e.t.Fatal(err)
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(res.Body)
	return res.StatusCode, res.Header, string(b)
}

func decode[T any](t *testing.T, body string) T {
	t.Helper()
	var v T
	if err := json.Unmarshal([]byte(body), &v); err != nil {
		t.Fatalf("decode: %v", err)
	}
	return v
}

func pkce() (verifier, challenge string) {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	verifier = base64.RawURLEncoding.EncodeToString(b)
	sum := sha256.Sum256([]byte(verifier))
	return verifier, base64.RawURLEncoding.EncodeToString(sum[:])
}

func (e env) registerClient(name string) string {
	e.t.Helper()
	code, _, body := e.send(http.MethodPost, "/oauth/register", "", "application/json", `{"client_name":"`+name+`","redirect_uris":["`+redirect+`"]}`)
	if code != http.StatusCreated {
		e.t.Fatalf("register = %d", code)
	}
	return decode[struct {
		ClientID string `json:"client_id"`
	}](e.t, body).ClientID
}

// authorize returns the consent page's request handle.
func (e env) authorize(clientID, challenge, state string) string {
	e.t.Helper()
	q := url.Values{
		"response_type": {"code"}, "client_id": {clientID}, "redirect_uri": {redirect}, "state": {state},
		"code_challenge": {challenge}, "code_challenge_method": {"S256"}, "resource": {e.srv.URL + "/mcp"}, "scope": {"heartbp.read offline_access"},
	}
	code, header, _ := e.send(http.MethodGet, "/oauth/authorize?"+q.Encode(), "", "", "")
	loc, _ := url.Parse(header.Get("Location"))
	if code != http.StatusFound || loc.Host != "web.example" || loc.Path != "/connect" {
		e.t.Fatalf("authorize = %d to host %q", code, loc.Host)
	}
	return loc.Query().Get("request")
}

func (e env) approve(handle, linkCode string) (int, url.Values) {
	e.t.Helper()
	code, _, body := e.send(http.MethodPost, "/oauth/requests/"+handle+"/approve", "", "application/json", `{"code":"`+linkCode+`"}`)
	if code != http.StatusOK {
		return code, nil
	}
	to, _ := url.Parse(decode[struct {
		RedirectTo string `json:"redirect_to"`
	}](e.t, body).RedirectTo)
	if to.Scheme+"://"+to.Host+to.Path != redirect {
		e.t.Fatalf("approve redirected to host %q", to.Host)
	}
	return code, to.Query()
}

type tokens struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	TokenType    string `json:"token_type"`
	Error        string `json:"error"`
}

func (e env) token(form url.Values) (int, tokens) {
	e.t.Helper()
	code, _, body := e.send(http.MethodPost, "/oauth/token", "", "application/x-www-form-urlencoded", form.Encode())
	return code, decode[tokens](e.t, body)
}

func (e env) exchange(clientID, code, verifier string) (int, tokens) {
	return e.token(url.Values{"grant_type": {"authorization_code"}, "code": {code}, "client_id": {clientID}, "redirect_uri": {redirect}, "code_verifier": {verifier}, "resource": {e.srv.URL + "/mcp"}})
}

// connect runs the whole flow: register, authorize, approve with a link code from the app, exchange.
func (e env) connect(appToken, name string) (clientID string, t tokens) {
	e.t.Helper()
	clientID = e.registerClient(name)
	verifier, challenge := pkce()
	handle := e.authorize(clientID, challenge, "s1")
	code, params := e.approve(handle, e.IssueLinkCode(e.t, appToken))
	if code != http.StatusOK || params.Get("state") != "s1" || params.Get("iss") != e.srv.URL {
		e.t.Fatalf("approve = %d", code)
	}
	status, t := e.exchange(clientID, params.Get("code"), verifier)
	if status != http.StatusOK || t.TokenType != "Bearer" || t.AccessToken == "" || t.RefreshToken == "" {
		e.t.Fatalf("exchange = %d %s", status, t.Error)
	}
	return clientID, t
}

type bearer struct{ token string }

func (b bearer) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.Header.Set("Authorization", "Bearer "+b.token)
	return http.DefaultTransport.RoundTrip(r)
}

func (e env) session(token string) *mcp.ClientSession {
	e.t.Helper()
	client := mcp.NewClient(&mcp.Implementation{Name: "test-client", Version: "1"}, nil)
	s, err := client.Connect(context.Background(), &mcp.StreamableClientTransport{Endpoint: e.srv.URL + "/mcp", HTTPClient: &http.Client{Transport: bearer{token}}, MaxRetries: -1}, nil)
	if err != nil {
		e.t.Fatalf("connect: %v", err)
	}
	e.t.Cleanup(func() { _ = s.Close() })
	return s
}

func (e env) push(token string, changes ...string) {
	e.t.Helper()
	code, _, body := e.send(http.MethodPost, "/v1/sync/push", token, "application/json", `{"changes":[`+strings.Join(changes, ",")+`]}`)
	if code != http.StatusOK || strings.Contains(body, `"rejected"`) {
		e.t.Fatalf("push = %d", code)
	}
}

func reading(s, d int, at time.Time) string {
	return fmt.Sprintf(`{"entity":"bp_reading","base_version":0,"row":{"id":"%s","systolic_mmhg":%d,"diastolic_mmhg":%d,"measured_at":"%s","time_zone":"Africa/Cairo","source":"manual","created_at":"%s"}}`,
		uuid.NewV7(), s, d, at.Format(time.RFC3339), at.Format(time.RFC3339))
}

func TestAClientConnectsThroughOAuthAndCallsEveryTool(t *testing.T) {
	e := newEnv(t, config.DefaultAuthLimits())
	patient, other := e.NewPatient(t), e.NewPatient(t)
	now := time.Now().UTC()
	e.push(patient.AccessToken, reading(128, 82, now.Add(-time.Hour)), reading(142, 91, now.Add(-26*time.Hour)))
	e.push(other.AccessToken, reading(190, 125, now.Add(-time.Hour)))

	_, tok := e.connect(patient.AccessToken, "Claude")
	s := e.session(tok.AccessToken)

	listed, err := s.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"classify_reading", "get_latest_reading", "get_medications", "get_reading_insights", "get_readings_summary", "get_targets"}
	var names []string
	for _, tool := range listed.Tools {
		names = append(names, tool.Name)
		a := tool.Annotations
		if a == nil || !a.ReadOnlyHint || a.DestructiveHint == nil || *a.DestructiveHint || tool.Description == "" {
			t.Fatalf("%s is not marked read-only", tool.Name)
		}
	}
	slices.Sort(names)
	if !slices.Equal(names, want) {
		t.Fatalf("tools = %v", names)
	}

	calls := map[string]map[string]any{
		"get_latest_reading":   {},
		"get_readings_summary": {"period_days": 7},
		"classify_reading":     {"systolic_mmhg": 150, "diastolic_mmhg": 95},
		"get_targets":          {},
		"get_medications":      {"period_days": 30},
		"get_reading_insights": {},
	}
	for name, args := range calls {
		res, err := s.CallTool(context.Background(), &mcp.CallToolParams{Name: name, Arguments: args})
		if err != nil || res.IsError {
			t.Fatalf("%s failed", name)
		}
		out := decode[struct {
			Result     map[string]any       `json:"result"`
			Disclaimer mcpserver.Disclaimer `json:"disclaimer"`
		}](t, string(must(json.Marshal(res.StructuredContent))))
		if out.Disclaimer.English == "" || out.Disclaimer.Arabic == "" {
			t.Fatalf("%s has no disclaimer", name)
		}
		if name == "get_readings_summary" && out.Result["count"] != float64(2) {
			t.Fatalf("summary counted %v readings, want only this patient's 2", out.Result["count"])
		}
		if name == "get_latest_reading" && out.Result["reading"].(map[string]any)["systolic_mmhg"] != float64(128) {
			t.Fatal("latest reading is not this patient's")
		}
	}

	bad, err := s.CallTool(context.Background(), &mcp.CallToolParams{Name: "get_readings_summary", Arguments: map[string]any{"period_days": 365}})
	if err != nil || !bad.IsError {
		t.Fatal("an unsupported period must be a tool error")
	}
}

func TestMCPTokensAndAppTokensNeverCross(t *testing.T) {
	e := newEnv(t, config.DefaultAuthLimits())
	patient := e.NewPatient(t)
	clientID, tok := e.connect(patient.AccessToken, "ChatGPT")

	for _, route := range []struct{ method, path string }{
		{http.MethodGet, "/v1/devices"}, {http.MethodGet, "/v1/sync/pull"}, {http.MethodPost, "/v1/link-codes"},
		{http.MethodDelete, "/v1/me"}, {http.MethodPost, "/v1/auth/logout"},
	} {
		if code, _, _ := e.send(route.method, route.path, tok.AccessToken, "", ""); code != http.StatusUnauthorized {
			t.Fatalf("an MCP token at %s %s = %d", route.method, route.path, code)
		}
	}
	code, header, _ := e.send(http.MethodPost, "/mcp", patient.AccessToken, "application/json", `{}`)
	if code != http.StatusUnauthorized || !strings.Contains(header.Get("WWW-Authenticate"), "resource_metadata=") {
		t.Fatalf("an app token at /mcp = %d", code)
	}
	if code, _, _ := e.send(http.MethodPost, "/v1/auth/refresh", "", "application/json", `{"refresh_token":"`+tok.RefreshToken+`"}`); code != http.StatusUnauthorized {
		t.Fatalf("an MCP refresh token at the app's refresh = %d", code)
	}
	if code, out := e.token(url.Values{"grant_type": {"refresh_token"}, "refresh_token": {patient.RefreshToken}, "client_id": {clientID}}); code != http.StatusBadRequest || out.Error != "invalid_grant" {
		t.Fatalf("an app refresh token at the OAuth token endpoint = %d %s", code, out.Error)
	}
	if code, out := e.token(url.Values{"grant_type": {"refresh_token"}, "refresh_token": {tok.RefreshToken}, "client_id": {"someone-else"}}); code != http.StatusBadRequest || out.Error != "invalid_grant" {
		t.Fatalf("another client's refresh = %d %s", code, out.Error)
	}
	code, rotated := e.token(url.Values{"grant_type": {"refresh_token"}, "refresh_token": {tok.RefreshToken}, "client_id": {clientID}})
	if code != http.StatusOK || rotated.RefreshToken == tok.RefreshToken {
		t.Fatalf("refresh = %d", code)
	}
	e.session(rotated.AccessToken)
}

func TestRemovingTheDeviceRevokesTheClient(t *testing.T) {
	e := newEnv(t, config.DefaultAuthLimits())
	patient := e.NewPatient(t)
	clientID, tok := e.connect(patient.AccessToken, "Claude")

	_, _, body := e.send(http.MethodGet, "/v1/devices", patient.AccessToken, "", "")
	devices := decode[struct {
		Devices []struct {
			ID   string  `json:"id"`
			Kind *string `json:"kind"`
			Name *string `json:"name"`
		} `json:"devices"`
	}](t, body).Devices
	i := slices.IndexFunc(devices, func(d struct {
		ID   string  `json:"id"`
		Kind *string `json:"kind"`
		Name *string `json:"name"`
	}) bool {
		return d.Kind != nil && *d.Kind == "mcp"
	})
	if i < 0 || *devices[i].Name != "Claude" {
		t.Fatal("the client is not listed as a linked device")
	}
	if code, _, _ := e.send(http.MethodDelete, "/v1/devices/"+devices[i].ID, patient.AccessToken, "", ""); code != http.StatusNoContent {
		t.Fatalf("remove = %d", code)
	}
	if code, _, _ := e.send(http.MethodPost, "/mcp", tok.AccessToken, "application/json", `{}`); code != http.StatusUnauthorized {
		t.Fatalf("a removed client's token at /mcp = %d", code)
	}
	if code, out := e.token(url.Values{"grant_type": {"refresh_token"}, "refresh_token": {tok.RefreshToken}, "client_id": {clientID}}); code != http.StatusBadRequest || out.Error != "invalid_grant" {
		t.Fatalf("a removed client's refresh = %d %s", code, out.Error)
	}
}

func TestCodesAreCheckedAtEveryStep(t *testing.T) {
	e := newEnv(t, config.DefaultAuthLimits())
	patient := e.NewPatient(t)
	clientID := e.registerClient("Claude")
	verifier, challenge := pkce()
	handle := e.authorize(clientID, challenge, "s2")

	if code, _ := e.approve(handle, "ZZZZ9999"); code != http.StatusUnauthorized {
		t.Fatalf("a wrong link code = %d", code)
	}
	if code, _, _ := e.send(http.MethodGet, "/oauth/requests/"+handle, "", "", ""); code != http.StatusOK {
		t.Fatalf("the request must survive a wrong code, got %d", code)
	}
	if code, _ := e.approve("not-a-request", e.IssueLinkCode(t, patient.AccessToken)); code != http.StatusNotFound {
		t.Fatalf("an unknown request = %d", code)
	}
	code, params := e.approve(handle, e.IssueLinkCode(t, patient.AccessToken))
	if code != http.StatusOK {
		t.Fatalf("approve = %d", code)
	}
	if code, _ := e.approve(handle, e.IssueLinkCode(t, patient.AccessToken)); code != http.StatusNotFound {
		t.Fatalf("approving twice = %d", code)
	}

	if code, out := e.exchange(clientID, params.Get("code"), "wrong-verifier-wrong-verifier-wrong-verifier-x"); code != http.StatusBadRequest || out.Error != "invalid_grant" {
		t.Fatalf("a wrong PKCE verifier = %d %s", code, out.Error)
	}
	code, tok := e.exchange(clientID, params.Get("code"), verifier)
	if code != http.StatusOK {
		t.Fatalf("exchange = %d %s", code, tok.Error)
	}
	if code, out := e.exchange(clientID, params.Get("code"), verifier); code != http.StatusBadRequest || out.Error != "invalid_grant" {
		t.Fatalf("a reused code = %d %s", code, out.Error)
	}
	if code, _, _ := e.send(http.MethodPost, "/mcp", tok.AccessToken, "application/json", `{}`); code != http.StatusUnauthorized {
		t.Fatalf("tokens from a reused code must end, got %d", code)
	}

	q := url.Values{"response_type": {"code"}, "client_id": {clientID}, "redirect_uri": {"https://evil.example/cb"}, "code_challenge": {challenge}, "code_challenge_method": {"S256"}}
	if code, header, _ := e.send(http.MethodGet, "/oauth/authorize?"+q.Encode(), "", "", ""); code != http.StatusBadRequest || header.Get("Location") != "" {
		t.Fatalf("an unregistered redirect = %d to %q", code, header.Get("Location"))
	}
	q.Set("redirect_uri", redirect)
	q.Del("code_challenge")
	code, header, _ := e.send(http.MethodGet, "/oauth/authorize?"+q.Encode(), "", "", "")
	if loc, _ := url.Parse(header.Get("Location")); code != http.StatusFound || loc.Query().Get("error") != "invalid_request" {
		t.Fatalf("a missing PKCE challenge = %d", code)
	}

	denied := e.authorize(clientID, challenge, "s3")
	code, _, body := e.send(http.MethodPost, "/oauth/requests/"+denied+"/deny", "", "application/json", "")
	to, _ := url.Parse(decode[struct {
		RedirectTo string `json:"redirect_to"`
	}](t, body).RedirectTo)
	if code != http.StatusOK || to.Query().Get("error") != "access_denied" || to.Query().Get("state") != "s3" {
		t.Fatalf("deny = %d", code)
	}

	e.Clock.Advance(11 * time.Minute)
	late := e.authorize(clientID, challenge, "s4")
	e.Clock.Advance(11 * time.Minute)
	if code, _ := e.approve(late, e.IssueLinkCode(t, e.NewPatient(t).AccessToken)); code != http.StatusNotFound {
		t.Fatalf("an expired request = %d", code)
	}
}

func TestTheDiscoveryDocumentsPointAtEachOther(t *testing.T) {
	e := newEnv(t, config.DefaultAuthLimits())
	_, _, prm := e.send(http.MethodGet, "/.well-known/oauth-protected-resource/mcp", "", "", "")
	resource := decode[struct {
		Resource             string   `json:"resource"`
		AuthorizationServers []string `json:"authorization_servers"`
	}](t, prm)
	if resource.Resource != e.srv.URL+"/mcp" || len(resource.AuthorizationServers) != 1 {
		t.Fatalf("protected resource metadata = %+v", resource)
	}
	_, _, as := e.send(http.MethodGet, "/.well-known/oauth-authorization-server", "", "", "")
	meta := decode[map[string]any](t, as)
	if meta["issuer"] != resource.AuthorizationServers[0] || meta["client_id_metadata_document_supported"] != true ||
		!slices.Contains(meta["code_challenge_methods_supported"].([]any), any("S256")) {
		t.Fatalf("authorization server metadata = %v", meta)
	}
}

func TestEachAccountIsLimitedAtMCP(t *testing.T) {
	limits := config.DefaultAuthLimits()
	limits.MCPAccountMaxRequests = 3
	e := newEnv(t, limits)
	patient := e.NewPatient(t)
	_, tok := e.connect(patient.AccessToken, "Claude")
	codes := map[int]int{}
	for range 6 {
		code, _, _ := e.send(http.MethodPost, "/mcp", tok.AccessToken, "application/json", `{}`)
		codes[code]++
	}
	if codes[http.StatusTooManyRequests] != 3 {
		t.Fatalf("status counts = %v", codes)
	}
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}

func TestTheAppsOwnSessionApprovesWithoutACode(t *testing.T) {
	e := newEnv(t, config.DefaultAuthLimits())
	patient := e.NewPatient(t)
	clientID := e.registerClient("Claude")
	_, other := e.connect(e.NewPatient(t).AccessToken, "Claude")

	verifier, challenge := pkce()
	handle := e.authorize(clientID, challenge, "s5")
	for _, token := range []string{"", other.AccessToken} {
		if code, _, _ := e.send(http.MethodPost, "/oauth/requests/"+handle+"/approve-session", token, "application/json", ""); code != http.StatusUnauthorized {
			t.Fatalf("approving without an app token = %d", code)
		}
	}
	code, _, body := e.send(http.MethodPost, "/oauth/requests/"+handle+"/approve-session", patient.AccessToken, "application/json", "")
	if code != http.StatusOK {
		t.Fatalf("approve with the app session = %d", code)
	}
	to, _ := url.Parse(decode[struct {
		RedirectTo string `json:"redirect_to"`
	}](t, body).RedirectTo)
	status, tok := e.exchange(clientID, to.Query().Get("code"), verifier)
	if status != http.StatusOK || to.Query().Get("state") != "s5" {
		t.Fatalf("exchange = %d", status)
	}
	res, err := e.session(tok.AccessToken).CallTool(context.Background(), &mcp.CallToolParams{Name: "get_readings_summary", Arguments: map[string]any{"period_days": 7}})
	if err != nil || res.IsError {
		t.Fatal("the approved client cannot read")
	}
	_, _, devices := e.send(http.MethodGet, "/v1/devices", patient.AccessToken, "", "")
	if !strings.Contains(devices, `"kind":"mcp"`) {
		t.Fatal("the approving patient does not list the client")
	}
}
