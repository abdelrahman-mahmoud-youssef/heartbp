package auth

import (
	"encoding/json/v2"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/httpx"
)

type OAuthHandler struct {
	server   *OAuthServer
	require  func(http.Handler) http.Handler
	clientIP func(*http.Request) string
	logger   *slog.Logger
}

// require is the app's own token check (Handler.Require), so only the patient's app or linked browser approves.
func NewOAuthHandler(server *OAuthServer, require func(http.Handler) http.Handler, clientIP func(*http.Request) string, logger *slog.Logger) *OAuthHandler {
	return &OAuthHandler{server: server, require: require, clientIP: clientIP, logger: logger}
}

func (h *OAuthHandler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /.well-known/oauth-authorization-server", h.metadata)
	mux.HandleFunc("POST /oauth/register", h.register)
	mux.HandleFunc("GET /oauth/authorize", h.authorize)
	mux.HandleFunc("POST /oauth/token", h.token)
	mux.Handle("GET /oauth/requests/{handle}", httpx.Handle(h.logger, h.pending))
	mux.Handle("POST /oauth/requests/{handle}/approve", httpx.Handle(h.logger, h.approve))
	mux.Handle("POST /oauth/requests/{handle}/deny", httpx.Handle(h.logger, h.deny))
	mux.Handle("POST /oauth/requests/{handle}/approve-session", h.require(httpx.Handle(h.logger, h.approveSession)))
}

func noStore(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Pragma", "no-cache")
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.MarshalWrite(w, v)
}

// writeOAuthError answers in RFC 6749's error shape; anything unexpected is logged by route and kind only.
func (h *OAuthHandler) writeOAuthError(w http.ResponseWriter, r *http.Request, err error) {
	noStore(w)
	if oe, ok := errors.AsType[*OAuthError](err); ok {
		status := http.StatusBadRequest
		if oe.Code == "invalid_client" {
			status = http.StatusUnauthorized
		}
		writeJSON(w, status, map[string]string{"error": oe.Code, "error_description": oe.Description})
		return
	}
	if limited, ok := errors.AsType[*RateLimitedError](err); ok {
		w.Header().Set("Retry-After", strconv.Itoa(int(limited.RetryAfter.Seconds())))
		writeJSON(w, http.StatusTooManyRequests, map[string]string{"error": "slow_down", "error_description": "too many requests"})
		return
	}
	h.logger.ErrorContext(r.Context(), "oauth request failed", "route", r.Pattern)
	writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "server_error"})
}

func (h *OAuthHandler) metadata(w http.ResponseWriter, _ *http.Request) {
	issuer := h.server.Issuer()
	writeJSON(w, http.StatusOK, map[string]any{
		"issuer":                                         issuer,
		"authorization_endpoint":                         issuer + "/oauth/authorize",
		"token_endpoint":                                 issuer + "/oauth/token",
		"registration_endpoint":                          issuer + "/oauth/register",
		"response_types_supported":                       []string{"code"},
		"grant_types_supported":                          []string{"authorization_code", "refresh_token"},
		"code_challenge_methods_supported":               []string{"S256"},
		"token_endpoint_auth_methods_supported":          []string{"none"},
		"scopes_supported":                               []string{ScopeRead, scopeOffline},
		"client_id_metadata_document_supported":          true,
		"authorization_response_iss_parameter_supported": true,
	})
}

type registrationRequest struct {
	ClientName   string   `json:"client_name"`
	RedirectURIs []string `json:"redirect_uris"`
}

func (h *OAuthHandler) register(w http.ResponseWriter, r *http.Request) {
	var in registrationRequest
	body, err := io.ReadAll(io.LimitReader(r.Body, 16<<10))
	if err != nil || json.Unmarshal(body, &in) != nil {
		h.writeOAuthError(w, r, &OAuthError{Code: "invalid_client_metadata", Description: "the body must be client metadata JSON"})
		return
	}
	client, err := h.server.RegisterClient(r.Context(), in.ClientName, in.RedirectURIs, h.clientIP(r))
	if err != nil {
		h.writeOAuthError(w, r, err)
		return
	}
	noStore(w)
	writeJSON(w, http.StatusCreated, map[string]any{
		"client_id":                  client.ID,
		"client_id_issued_at":        h.server.s.now().Unix(),
		"client_name":                client.Name,
		"redirect_uris":              client.RedirectURIs,
		"token_endpoint_auth_method": "none",
		"grant_types":                []string{"authorization_code", "refresh_token"},
		"response_types":             []string{"code"},
	})
}

func (h *OAuthHandler) authorize(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	target, err := h.server.Authorize(r.Context(), AuthorizationRequest{
		ResponseType: q.Get("response_type"), ClientID: q.Get("client_id"), RedirectURI: q.Get("redirect_uri"),
		CodeChallenge: q.Get("code_challenge"), CodeChallengeMethod: q.Get("code_challenge_method"),
		State: q.Get("state"), Scope: q.Get("scope"), Resource: q.Get("resource"),
	}, h.clientIP(r))
	if err != nil {
		h.writeOAuthError(w, r, err)
		return
	}
	noStore(w)
	http.Redirect(w, r, target, http.StatusFound)
}

func (h *OAuthHandler) token(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
	if err := r.ParseForm(); err != nil {
		h.writeOAuthError(w, r, &OAuthError{Code: "invalid_request", Description: "the body must be form-encoded"})
		return
	}
	f := r.PostForm
	var (
		out TokenResponse
		err error
	)
	switch f.Get("grant_type") {
	case "authorization_code":
		out, err = h.server.Exchange(r.Context(), f.Get("code"), f.Get("client_id"), f.Get("redirect_uri"), f.Get("code_verifier"), f.Get("resource"), h.clientIP(r))
	case "refresh_token":
		out, err = h.server.Refresh(r.Context(), f.Get("refresh_token"), f.Get("client_id"), h.clientIP(r))
	default:
		err = &OAuthError{Code: "unsupported_grant_type", Description: "use authorization_code or refresh_token"}
	}
	if err != nil {
		h.writeOAuthError(w, r, err)
		return
	}
	noStore(w)
	writeJSON(w, http.StatusOK, map[string]any{
		"access_token":  out.AccessToken,
		"token_type":    "Bearer",
		"expires_in":    seconds(h.server.s.limits.AccessTokenLifetime),
		"refresh_token": out.RefreshToken,
		"scope":         out.Scope,
	})
}

type pendingResponse struct {
	ClientName   string    `json:"client_name"`
	RedirectHost string    `json:"redirect_host"`
	ExpiresAt    time.Time `json:"expires_at"`
}

type approveRequest struct {
	Code string `json:"code"`
	code string
}

func (r *approveRequest) Validate() error {
	code, ok := normalizeLinkCode(r.Code)
	if !ok {
		return httpx.ValidationError(map[string]string{"code": "invalid"})
	}
	r.code = code
	return nil
}

type redirectResponse struct {
	RedirectTo string `json:"redirect_to"`
}

var errAuthorizationNotFound = &httpx.Error{Status: http.StatusNotFound, Code: httpx.CodeAuthorizationRequestInvalid, Message: "the connection request expired or was already answered"}

func (h *OAuthHandler) pending(w http.ResponseWriter, r *http.Request) error {
	p, err := h.server.Pending(r.Context(), r.PathValue("handle"))
	if errors.Is(err, ErrAuthorizationNotFound) {
		return errAuthorizationNotFound
	}
	if err != nil {
		return err
	}
	return httpx.JSON(w, http.StatusOK, pendingResponse{ClientName: p.ClientName, RedirectHost: p.RedirectHost, ExpiresAt: p.ExpiresAt.UTC()})
}

func (h *OAuthHandler) approve(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.Decode[approveRequest](r)
	if err != nil {
		return err
	}
	target, err := h.server.Approve(r.Context(), r.PathValue("handle"), in.code, h.clientIP(r))
	if errors.Is(err, ErrAuthorizationNotFound) {
		return errAuthorizationNotFound
	}
	if err != nil {
		return mapError(w, err)
	}
	return httpx.JSON(w, http.StatusOK, redirectResponse{RedirectTo: target})
}

func (h *OAuthHandler) approveSession(w http.ResponseWriter, r *http.Request) error {
	target, err := h.server.ApproveAs(r.Context(), r.PathValue("handle"), principalFrom(r.Context()))
	if errors.Is(err, ErrAuthorizationNotFound) {
		return errAuthorizationNotFound
	}
	if err != nil {
		return err
	}
	return httpx.JSON(w, http.StatusOK, redirectResponse{RedirectTo: target})
}

func (h *OAuthHandler) deny(w http.ResponseWriter, r *http.Request) error {
	target, err := h.server.Deny(r.Context(), r.PathValue("handle"))
	if errors.Is(err, ErrAuthorizationNotFound) {
		return errAuthorizationNotFound
	}
	if err != nil {
		return err
	}
	return httpx.JSON(w, http.StatusOK, redirectResponse{RedirectTo: target})
}
