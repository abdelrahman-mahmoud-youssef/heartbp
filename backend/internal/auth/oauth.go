package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/netip"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
)

const (
	ScopeRead       = "heartbp.read"
	scopeOffline    = "offline_access"
	maxClientName   = 100
	maxRedirectURIs = 10
	attemptOAuth    = attemptKind("oauth")
	attemptMCP      = attemptKind("mcp")
)

// OAuthError is an error in RFC 6749's shape: Code is one of its error codes.
type OAuthError struct {
	Code        string
	Description string
}

func (e *OAuthError) Error() string { return e.Code + ": " + e.Description }

var (
	ErrClientUnknown         = &OAuthError{Code: "invalid_client", Description: "unknown client"}
	ErrRedirectMismatch      = &OAuthError{Code: "invalid_request", Description: "redirect_uri is not registered for this client"}
	ErrAuthorizationNotFound = errors.New("authorization request not found")
	errGrant                 = &OAuthError{Code: "invalid_grant", Description: "the code or refresh token is invalid"}
)

type OAuthClient struct {
	ID           string
	Name         string
	RedirectURIs []string
}

// ClientFetcher resolves a client ID that is a URL: a client ID metadata document.
type ClientFetcher interface {
	Fetch(ctx context.Context, clientID string) (OAuthClient, error)
}

// OAuthServer is the authorization server for MCP clients. The patient approves with a link code from the
// app, and the client becomes a linked device of kind "mcp" whose tokens work only at the resource.
type OAuthServer struct {
	s        *Service
	issuer   string
	resource string
	web      string
	fetcher  ClientFetcher
}

func NewOAuthServer(s *Service, publicAPIURL, publicWebURL string, fetcher ClientFetcher) *OAuthServer {
	return &OAuthServer{s: s, issuer: publicAPIURL, resource: publicAPIURL + "/mcp", web: publicWebURL, fetcher: fetcher}
}

func (o *OAuthServer) Issuer() string   { return o.issuer }
func (o *OAuthServer) Resource() string { return o.resource }

func randomToken() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

// cleanName keeps a client-chosen name printable and short: it is shown to the patient and stored.
func cleanName(name string) string {
	name = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) {
			return -1
		}
		return r
	}, name)
	name = strings.Join(strings.Fields(name), " ")
	if runes := []rune(name); len(runes) > maxClientName {
		name = string(runes[:maxClientName])
	}
	return name
}

func loopback(host string) bool {
	if host == "localhost" {
		return true
	}
	ip, err := netip.ParseAddr(host)
	return err == nil && ip.IsLoopback()
}

// validRedirect accepts https, or http only to the patient's own computer (native and CLI clients).
func validRedirect(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Fragment != "" || u.User != nil || u.Host == "" || u.Opaque != "" {
		return false
	}
	return u.Scheme == "https" || (u.Scheme == "http" && loopback(u.Hostname()))
}

// matchRedirect is exact, except that a loopback redirect may use any port (RFC 8252 §7.3).
func matchRedirect(registered []string, got string) bool {
	if slices.Contains(registered, got) {
		return true
	}
	g, err := url.Parse(got)
	if err != nil || g.Scheme != "http" || !loopback(g.Hostname()) {
		return false
	}
	for _, r := range registered {
		u, err := url.Parse(r)
		if err == nil && u.Scheme == "http" && u.Hostname() == g.Hostname() && u.Path == g.Path && u.RawQuery == g.RawQuery {
			return true
		}
	}
	return false
}

func (o *OAuthServer) RegisterClient(ctx context.Context, name string, redirects []string, ip string) (OAuthClient, error) {
	if err := o.s.admit(ctx, attemptOAuth, o.s.limits.OAuthIPMaxRequests, ip); err != nil {
		return OAuthClient{}, err
	}
	name = cleanName(name)
	if name == "" || len(redirects) == 0 || len(redirects) > maxRedirectURIs || slices.ContainsFunc(redirects, func(r string) bool { return !validRedirect(r) }) {
		return OAuthClient{}, &OAuthError{Code: "invalid_client_metadata", Description: "client_name and https redirect_uris are required"}
	}
	client := OAuthClient{ID: "hbp_" + randomToken(), Name: name, RedirectURIs: redirects}
	if err := o.s.q.InsertOAuthClient(ctx, dbgen.InsertOAuthClientParams{ClientID: client.ID, ClientName: client.Name, RedirectUris: client.RedirectURIs, CreatedAt: o.s.now()}); err != nil {
		return OAuthClient{}, fmt.Errorf("insert oauth client: %w", err)
	}
	return client, nil
}

func (o *OAuthServer) Client(ctx context.Context, clientID string) (OAuthClient, error) {
	if strings.HasPrefix(clientID, "https://") {
		client, err := o.fetcher.Fetch(ctx, clientID)
		if err != nil {
			return OAuthClient{}, ErrClientUnknown
		}
		return client, nil
	}
	row, err := o.s.q.GetOAuthClient(ctx, clientID)
	if errors.Is(err, pgx.ErrNoRows) {
		return OAuthClient{}, ErrClientUnknown
	}
	if err != nil {
		return OAuthClient{}, fmt.Errorf("load oauth client: %w", err)
	}
	return OAuthClient{ID: row.ClientID, Name: row.ClientName, RedirectURIs: row.RedirectUris}, nil
}

type AuthorizationRequest struct {
	ResponseType        string
	ClientID            string
	RedirectURI         string
	CodeChallenge       string
	CodeChallengeMethod string
	State               string
	Scope               string
	Resource            string
}

// Redirect builds the URL that sends the browser back to the client, with the issuer (RFC 9207).
func (o *OAuthServer) Redirect(redirectURI string, params url.Values) string {
	params.Set("iss", o.issuer)
	sep := "?"
	if strings.Contains(redirectURI, "?") {
		sep = "&"
	}
	return redirectURI + sep + params.Encode()
}

func (o *OAuthServer) scope(requested string) (string, bool) {
	scopes := strings.Fields(requested)
	if len(scopes) == 0 {
		return ScopeRead, true
	}
	for _, s := range scopes {
		if s != ScopeRead && s != scopeOffline {
			return "", false
		}
	}
	if !slices.Contains(scopes, ScopeRead) {
		scopes = append([]string{ScopeRead}, scopes...)
	}
	return strings.Join(scopes, " "), true
}

// Authorize checks a request and stores it for the patient's approval. An unknown client or redirect gets an
// error (never a redirect); any other problem is returned as a redirect to the client with the error.
func (o *OAuthServer) Authorize(ctx context.Context, in AuthorizationRequest, ip string) (consentURL string, err error) {
	if err := o.s.admit(ctx, attemptOAuth, o.s.limits.OAuthIPMaxRequests, ip); err != nil {
		return "", err
	}
	client, err := o.Client(ctx, in.ClientID)
	if err != nil {
		return "", err
	}
	if !matchRedirect(client.RedirectURIs, in.RedirectURI) {
		return "", ErrRedirectMismatch
	}
	fail := func(code, description string) (string, error) {
		params := url.Values{"error": {code}, "error_description": {description}}
		if in.State != "" {
			params.Set("state", in.State)
		}
		return o.Redirect(in.RedirectURI, params), nil
	}
	scope, ok := o.scope(in.Scope)
	switch {
	case in.ResponseType != "code":
		return fail("unsupported_response_type", "only the authorization code flow is supported")
	case in.CodeChallengeMethod != "S256" || len(in.CodeChallenge) != 43:
		return fail("invalid_request", "PKCE with S256 is required")
	case in.Resource != "" && in.Resource != o.resource:
		return fail("invalid_target", "unknown resource")
	case !ok:
		return fail("invalid_scope", "unknown scope")
	case len(in.State) > 512:
		return fail("invalid_request", "state is too long")
	}
	handle := randomToken()
	var state *string
	if in.State != "" {
		state = &in.State
	}
	if err := o.s.q.InsertOAuthRequest(ctx, dbgen.InsertOAuthRequestParams{
		HandleHash: hashToken(handle), ClientID: client.ID, ClientName: client.Name, RedirectUri: in.RedirectURI,
		CodeChallenge: in.CodeChallenge, State: state, Scope: scope, ExpiresAt: o.s.now().Add(o.s.limits.OAuthRequestLifetime),
	}); err != nil {
		return "", fmt.Errorf("insert oauth request: %w", err)
	}
	return o.web + "/connect?" + url.Values{"request": {handle}}.Encode(), nil
}

type PendingAuthorization struct {
	ClientName   string
	RedirectHost string
	ExpiresAt    time.Time
}

func (o *OAuthServer) Pending(ctx context.Context, handle string) (PendingAuthorization, error) {
	row, err := o.s.q.GetOAuthRequest(ctx, dbgen.GetOAuthRequestParams{HandleHash: hashToken(handle), ExpiresAt: o.s.now()})
	if errors.Is(err, pgx.ErrNoRows) {
		return PendingAuthorization{}, ErrAuthorizationNotFound
	}
	if err != nil {
		return PendingAuthorization{}, fmt.Errorf("load oauth request: %w", err)
	}
	u, _ := url.Parse(row.RedirectUri)
	return PendingAuthorization{ClientName: row.ClientName, RedirectHost: u.Hostname(), ExpiresAt: row.ExpiresAt}, nil
}

// Approve checks the patient's link code, adds the client as a linked device and returns the redirect with a
// one-time code. A wrong link code leaves the request in place so the patient can try again.
func (o *OAuthServer) Approve(ctx context.Context, handle, linkCode, ip string) (string, error) {
	if err := o.s.admit(ctx, attemptLink, o.s.limits.LinkIPMaxRequests, ip); err != nil {
		return "", err
	}
	return o.approve(ctx, handle, func(tx pgx.Tx, q *dbgen.Queries, now time.Time) (uuid.UUID, error) {
		return o.s.consumeLinkCode(ctx, tx, q, linkCode, now)
	})
}

// ApproveAs approves for the patient whose app or linked browser is signed in: the app's own session stands
// in for the link code. Only an app token reaches here.
func (o *OAuthServer) ApproveAs(ctx context.Context, handle string, p Principal) (string, error) {
	return o.approve(ctx, handle, func(pgx.Tx, *dbgen.Queries, time.Time) (uuid.UUID, error) {
		return p.PatientID, nil
	})
}

func (o *OAuthServer) approve(ctx context.Context, handle string, patient func(pgx.Tx, *dbgen.Queries, time.Time) (uuid.UUID, error)) (string, error) {
	now := o.s.now().UTC().Truncate(time.Microsecond)
	tx, err := o.s.pool.Begin(ctx)
	if err != nil {
		return "", fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := o.s.q.WithTx(tx)

	if _, err := q.GetOAuthRequest(ctx, dbgen.GetOAuthRequestParams{HandleHash: hashToken(handle), ExpiresAt: now}); errors.Is(err, pgx.ErrNoRows) {
		return "", ErrAuthorizationNotFound
	} else if err != nil {
		return "", fmt.Errorf("load oauth request: %w", err)
	}
	patientID, err := patient(tx, q, now)
	if err != nil {
		return "", err
	}
	req, err := q.TakeOAuthRequest(ctx, dbgen.TakeOAuthRequestParams{HandleHash: hashToken(handle), ExpiresAt: now})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrAuthorizationNotFound
	}
	if err != nil {
		return "", fmt.Errorf("take oauth request: %w", err)
	}
	deviceID := uuid.NewV7()
	if err := q.InsertMCPDevice(ctx, dbgen.InsertMCPDeviceParams{ID: deviceID, PatientID: patientID, Name: &req.ClientName, OauthClientID: &req.ClientID, CreatedAt: now}); err != nil {
		return "", fmt.Errorf("insert mcp device: %w", err)
	}
	code := randomToken()
	if err := q.InsertOAuthCode(ctx, dbgen.InsertOAuthCodeParams{
		CodeHash: hashToken(code), PatientID: patientID, DeviceID: deviceID, ClientID: req.ClientID, RedirectUri: req.RedirectUri,
		CodeChallenge: req.CodeChallenge, Scope: req.Scope, ExpiresAt: now.Add(o.s.limits.OAuthCodeLifetime),
	}); err != nil {
		return "", fmt.Errorf("insert oauth code: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return "", fmt.Errorf("commit approval: %w", err)
	}
	params := url.Values{"code": {code}}
	if req.State != nil {
		params.Set("state", *req.State)
	}
	return o.Redirect(req.RedirectUri, params), nil
}

func (o *OAuthServer) Deny(ctx context.Context, handle string) (string, error) {
	req, err := o.s.q.TakeOAuthRequest(ctx, dbgen.TakeOAuthRequestParams{HandleHash: hashToken(handle), ExpiresAt: o.s.now()})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrAuthorizationNotFound
	}
	if err != nil {
		return "", fmt.Errorf("take oauth request: %w", err)
	}
	params := url.Values{"error": {"access_denied"}, "error_description": {"the patient declined"}}
	if req.State != nil {
		params.Set("state", *req.State)
	}
	return o.Redirect(req.RedirectUri, params), nil
}

type TokenResponse struct {
	Session
	Scope string
}

func pkceMatches(challenge, verifier string) bool {
	if len(verifier) < 43 || len(verifier) > 128 || strings.ContainsFunc(verifier, func(r rune) bool {
		return (r < 'A' || r > 'Z') && (r < 'a' || r > 'z') && (r < '0' || r > '9') && !strings.ContainsRune("-._~", r)
	}) {
		return false
	}
	sum := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:]) == challenge
}

// The token endpoint is called by the clients' servers, which share a few addresses across every patient;
// counting by client as well keeps one busy client from locking out the rest.
func tokenLimitKey(ip, clientID string) string {
	return rateLimitAddress(ip) + "|" + clientID
}

// Exchange trades a code for tokens once. A second use ends the tokens the first one issued (RFC 6749 §4.1.2).
func (o *OAuthServer) Exchange(ctx context.Context, code, clientID, redirectURI, verifier, resource, ip string) (TokenResponse, error) {
	if err := o.s.admit(ctx, attemptOAuth, o.s.limits.OAuthIPMaxRequests, tokenLimitKey(ip, clientID)); err != nil {
		return TokenResponse{}, err
	}
	if resource != "" && resource != o.resource {
		return TokenResponse{}, &OAuthError{Code: "invalid_target", Description: "unknown resource"}
	}
	now := o.s.now().UTC().Truncate(time.Microsecond)
	tx, err := o.s.pool.Begin(ctx)
	if err != nil {
		return TokenResponse{}, fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := o.s.q.WithTx(tx)

	hash := hashToken(code)
	row, err := q.GetOAuthCodeForUpdate(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return TokenResponse{}, errGrant
	}
	if err != nil {
		return TokenResponse{}, fmt.Errorf("load oauth code: %w", err)
	}
	if row.UsedAt != nil {
		if row.FamilyID != nil {
			if err := o.s.revoke(ctx, q, *row.FamilyID, now); err != nil {
				return TokenResponse{}, err
			}
			if err := tx.Commit(ctx); err != nil {
				return TokenResponse{}, fmt.Errorf("commit code reuse: %w", err)
			}
		}
		return TokenResponse{}, errGrant
	}
	if !now.Before(row.ExpiresAt) || row.ClientID != clientID || row.RedirectUri != redirectURI || !pkceMatches(row.CodeChallenge, verifier) {
		return TokenResponse{}, errGrant
	}
	session, err := o.s.startFamily(ctx, q, device{patientID: row.PatientID, id: row.DeviceID}, AudienceMCP, now)
	if err != nil {
		return TokenResponse{}, err
	}
	if err := q.MarkOAuthCodeUsed(ctx, dbgen.MarkOAuthCodeUsedParams{CodeHash: hash, UsedAt: &now, FamilyID: &session.familyID}); err != nil {
		return TokenResponse{}, fmt.Errorf("mark oauth code used: %w", err)
	}
	if err := q.TouchDevice(ctx, dbgen.TouchDeviceParams{ID: row.DeviceID, LastUsedAt: now}); err != nil {
		return TokenResponse{}, fmt.Errorf("touch device: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return TokenResponse{}, fmt.Errorf("commit exchange: %w", err)
	}
	return TokenResponse{Session: session, Scope: row.Scope}, nil
}

// Refresh rotates an MCP client's refresh token; the app's tokens are refused here and MCP tokens at /v1/auth/refresh.
func (o *OAuthServer) Refresh(ctx context.Context, refreshToken, clientID, ip string) (TokenResponse, error) {
	if err := o.s.admit(ctx, attemptOAuth, o.s.limits.OAuthIPMaxRequests, tokenLimitKey(ip, clientID)); err != nil {
		return TokenResponse{}, err
	}
	session, err := o.s.refresh(ctx, refreshToken, func(row dbgen.GetRefreshTokenForUpdateRow) bool {
		return row.Audience == AudienceMCP && row.OauthClientID != nil && *row.OauthClientID == clientID
	})
	if errors.Is(err, ErrRefreshInvalid) {
		return TokenResponse{}, errGrant
	}
	return TokenResponse{Session: session, Scope: ScopeRead}, err
}

// AuthenticateMCP accepts only tokens issued to an MCP client.
func (o *OAuthServer) AuthenticateMCP(ctx context.Context, accessToken string) (Principal, error) {
	p, err := o.s.Authenticate(ctx, accessToken)
	if err == nil && p.Audience != AudienceMCP {
		return Principal{}, ErrUnauthorized
	}
	return p, err
}

// AdmitMCP counts a request against the account's hourly limit at /mcp.
func (o *OAuthServer) AdmitMCP(ctx context.Context, patientID uuid.UUID) error {
	return o.s.admit(ctx, attemptMCP, o.s.limits.MCPAccountMaxRequests, "patient:"+patientID.String())
}
