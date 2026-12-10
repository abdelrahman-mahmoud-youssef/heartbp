package auth

import (
	"context"
	"encoding/base64"
	"errors"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/httpx"
)

type Handler struct {
	service  *Service
	clientIP func(*http.Request) string
	logger   *slog.Logger
}

func NewHandler(service *Service, clientIP func(*http.Request) string, logger *slog.Logger) *Handler {
	return &Handler{service: service, clientIP: clientIP, logger: logger}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.Handle("POST /v1/auth/device/register", httpx.Handle(h.logger, h.register))
	mux.Handle("POST /v1/auth/device/session", httpx.Handle(h.logger, h.startSession))
	mux.Handle("POST /v1/auth/refresh", httpx.Handle(h.logger, h.refresh))
	mux.Handle("POST /v1/auth/logout", h.Require(httpx.Handle(h.logger, h.logout)))
	mux.Handle("DELETE /v1/me", h.Require(httpx.Handle(h.logger, h.deleteAccount)))
	mux.Handle("POST /v1/auth/link", httpx.Handle(h.logger, h.link))
	mux.Handle("POST /v1/link-codes", h.Require(httpx.Handle(h.logger, h.issueLinkCode)))
	mux.Handle("GET /v1/devices", h.Require(httpx.Handle(h.logger, h.listDevices)))
	mux.Handle("DELETE /v1/devices/{id}", h.Require(httpx.Handle(h.logger, h.removeDevice)))
}

var deviceKinds = map[string]bool{"ios": true, "android": true, "web": true}

type deviceSecret struct {
	DeviceSecret string `json:"device_secret"`
	secret       []byte
}

func (r *deviceSecret) Validate() error {
	secret, err := base64.RawURLEncoding.DecodeString(r.DeviceSecret)
	if err != nil || len(secret) != deviceSecretBytes {
		return httpx.ValidationError(map[string]string{"device_secret": "invalid"})
	}
	r.secret = secret
	return nil
}

// Builds before linked devices send no kind.
type newDevice struct {
	deviceSecret `json:",inline"`
	Kind         *string `json:"kind,omitempty"`
}

func (r *newDevice) Validate() error {
	if r.Kind != nil && !deviceKinds[*r.Kind] {
		return httpx.ValidationError(map[string]string{"kind": "invalid"})
	}
	return r.deviceSecret.Validate()
}

type linkRequest struct {
	Code      string `json:"code"`
	newDevice `json:",inline"`
	code      string
}

func (r *linkRequest) Validate() error {
	code, ok := normalizeLinkCode(r.Code)
	if !ok {
		return httpx.ValidationError(map[string]string{"code": "invalid"})
	}
	r.code = code
	return r.newDevice.Validate()
}

type linkCodeResponse struct {
	Code             string    `json:"code"`
	ExpiresAt        time.Time `json:"expires_at"`
	ExpiresInSeconds int       `json:"expires_in_seconds"`
}

type deviceResponse struct {
	ID         uuid.UUID `json:"id"`
	Kind       *string   `json:"kind"`
	Name       *string   `json:"name,omitempty"`
	CreatedAt  time.Time `json:"created_at"`
	LastUsedAt time.Time `json:"last_used_at"`
	Current    bool      `json:"current"`
}

type devicesResponse struct {
	Devices []deviceResponse `json:"devices"`
}

func (h *Handler) link(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.Decode[linkRequest](r)
	if err != nil {
		return err
	}
	session, err := h.service.Link(r.Context(), in.code, in.secret, in.Kind, h.clientIP(r))
	if err != nil {
		return mapError(w, err)
	}
	return httpx.JSON(w, http.StatusOK, toSessionResponse(session))
}

func (h *Handler) issueLinkCode(w http.ResponseWriter, r *http.Request) error {
	code, err := h.service.IssueLinkCode(r.Context(), principalFrom(r.Context()))
	if err != nil {
		return err
	}
	return httpx.JSON(w, http.StatusCreated, linkCodeResponse{
		Code:             code.Code,
		ExpiresAt:        code.ExpiresAt.UTC(),
		ExpiresInSeconds: seconds(h.service.limits.LinkCodeLifetime),
	})
}

func (h *Handler) listDevices(w http.ResponseWriter, r *http.Request) error {
	devices, err := h.service.ListDevices(r.Context(), principalFrom(r.Context()))
	if err != nil {
		return err
	}
	out := devicesResponse{Devices: make([]deviceResponse, len(devices))}
	for i, d := range devices {
		out.Devices[i] = deviceResponse{ID: d.ID, Kind: d.Kind, Name: d.Name, CreatedAt: d.CreatedAt.UTC(), LastUsedAt: d.LastUsedAt.UTC(), Current: d.Current}
	}
	return httpx.JSON(w, http.StatusOK, out)
}

func (h *Handler) removeDevice(w http.ResponseWriter, r *http.Request) error {
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		return &httpx.Error{Status: http.StatusNotFound, Code: httpx.CodeNotFound, Message: "no such device"}
	}
	if err := h.service.RemoveDevice(r.Context(), principalFrom(r.Context()), id); err != nil {
		return mapError(w, err)
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

type sessionRequest struct {
	PatientID    uuid.UUID `json:"patient_id"`
	deviceSecret `json:",inline"`
}

func (r *sessionRequest) Validate() error {
	if r.PatientID == (uuid.UUID{}) {
		return httpx.ValidationError(map[string]string{"patient_id": "invalid"})
	}
	return r.deviceSecret.Validate()
}

type refreshRequest struct {
	RefreshToken string `json:"refresh_token"`
}

func (r *refreshRequest) Validate() error {
	if r.RefreshToken == "" || len(r.RefreshToken) > 128 {
		return httpx.ValidationError(map[string]string{"refresh_token": "invalid"})
	}
	return nil
}

type sessionResponse struct {
	PatientID        uuid.UUID `json:"patient_id"`
	AccessToken      string    `json:"access_token"`
	AccessExpiresAt  time.Time `json:"access_expires_at"`
	RefreshToken     string    `json:"refresh_token"`
	RefreshExpiresAt time.Time `json:"refresh_expires_at"`
}

func (h *Handler) register(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.Decode[newDevice](r)
	if err != nil {
		return err
	}
	session, err := h.service.Register(r.Context(), in.secret, in.Kind, h.clientIP(r))
	if err != nil {
		return mapError(w, err)
	}
	return httpx.JSON(w, http.StatusOK, toSessionResponse(session))
}

func (h *Handler) startSession(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.Decode[sessionRequest](r)
	if err != nil {
		return err
	}
	session, err := h.service.StartSession(r.Context(), in.PatientID, in.secret, h.clientIP(r))
	if err != nil {
		return mapError(w, err)
	}
	return httpx.JSON(w, http.StatusOK, toSessionResponse(session))
}

func (h *Handler) refresh(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.Decode[refreshRequest](r)
	if err != nil {
		return err
	}
	session, err := h.service.Refresh(r.Context(), in.RefreshToken)
	if err != nil {
		return mapError(w, err)
	}
	return httpx.JSON(w, http.StatusOK, toSessionResponse(session))
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) error {
	if err := h.service.Logout(r.Context(), principalFrom(r.Context())); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (h *Handler) deleteAccount(w http.ResponseWriter, r *http.Request) error {
	if err := h.service.DeleteAccount(r.Context(), principalFrom(r.Context())); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func toSessionResponse(s Session) sessionResponse {
	return sessionResponse{
		PatientID:        s.PatientID,
		AccessToken:      s.AccessToken,
		AccessExpiresAt:  s.AccessExpiresAt.UTC(),
		RefreshToken:     s.RefreshToken,
		RefreshExpiresAt: s.RefreshExpiresAt.UTC(),
	}
}

func mapError(w http.ResponseWriter, err error) error {
	var limited *RateLimitedError
	switch {
	case errors.As(err, &limited):
		w.Header().Set("Retry-After", strconv.Itoa(seconds(limited.RetryAfter)))
		return &httpx.Error{Status: http.StatusTooManyRequests, Code: httpx.CodeRateLimited, Message: "too many requests"}
	case errors.Is(err, ErrDeviceUnknown):
		return &httpx.Error{Status: http.StatusUnauthorized, Code: httpx.CodeDeviceUnknown, Message: "no account matches this device"}
	case errors.Is(err, ErrLinkCodeInvalid):
		return &httpx.Error{Status: http.StatusUnauthorized, Code: httpx.CodeLinkCodeInvalid, Message: "the code is wrong, expired or already used"}
	case errors.Is(err, ErrCurrentDevice):
		return &httpx.Error{Status: http.StatusConflict, Code: httpx.CodeCurrentDevice, Message: "a device cannot remove itself"}
	case errors.Is(err, ErrDeviceNotFound):
		return &httpx.Error{Status: http.StatusNotFound, Code: httpx.CodeNotFound, Message: "no such device"}
	case errors.Is(err, ErrRefreshInvalid):
		return &httpx.Error{Status: http.StatusUnauthorized, Code: httpx.CodeRefreshInvalid, Message: "start a new session with the device secret"}
	}
	return err
}

func seconds(d time.Duration) int {
	return int(math.Ceil(d.Seconds()))
}

type principalKey struct{}

func principalFrom(ctx context.Context) Principal {
	p, _ := ctx.Value(principalKey{}).(Principal)
	return p
}

// WithPrincipal is for transports outside this package that authenticate the token themselves, such as /mcp.
func WithPrincipal(ctx context.Context, p Principal) context.Context {
	return context.WithValue(ctx, principalKey{}, p)
}

func PatientID(ctx context.Context) uuid.UUID {
	return principalFrom(ctx).PatientID
}

var errUnauthorized = &httpx.Error{Status: http.StatusUnauthorized, Code: httpx.CodeUnauthorized, Message: "missing or invalid access token"}

func (h *Handler) Require(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok || token == "" {
			httpx.WriteError(w, r, h.logger, errUnauthorized)
			return
		}
		p, err := h.service.Authenticate(r.Context(), token)
		if err == nil && p.Audience != AudienceApp {
			err = ErrUnauthorized
		}
		if err != nil {
			if !errors.Is(err, ErrUnauthorized) {
				httpx.WriteError(w, r, h.logger, err)
				return
			}
			httpx.WriteError(w, r, h.logger, errUnauthorized)
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), principalKey{}, p)))
	})
}
