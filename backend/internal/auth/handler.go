package auth

import (
	"context"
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
	mux.Handle("POST /v1/auth/otp/request", httpx.Handle(h.logger, h.requestCode))
	mux.Handle("POST /v1/auth/otp/verify", httpx.Handle(h.logger, h.verifyCode))
	mux.Handle("POST /v1/auth/refresh", httpx.Handle(h.logger, h.refresh))
	mux.Handle("POST /v1/auth/logout", h.Require(httpx.Handle(h.logger, h.logout)))
	mux.Handle("DELETE /v1/me", h.Require(httpx.Handle(h.logger, h.deleteAccount)))
}

type phoneRequest struct {
	Phone  string `json:"phone"`
	Region string `json:"region,omitempty"`
	e164   string
}

func (r *phoneRequest) Validate() error {
	phone, err := normalizePhone(r.Phone, strings.ToUpper(r.Region))
	if err != nil {
		return httpx.ValidationError(map[string]string{"phone": "invalid"})
	}
	r.e164 = phone
	return nil
}

type verifyRequest struct {
	phoneRequest `json:",inline"`
	Code         string `json:"code"`
}

func (r *verifyRequest) Validate() error {
	if err := r.phoneRequest.Validate(); err != nil {
		return err
	}
	if len(r.Code) != codeDigits || strings.Trim(r.Code, "0123456789") != "" {
		return httpx.ValidationError(map[string]string{"code": "invalid"})
	}
	return nil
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

type codeRequestedResponse struct {
	ResendAfterSeconds int `json:"resend_after_seconds"`
}

type sessionResponse struct {
	PatientID        uuid.UUID `json:"patient_id"`
	AccessToken      string    `json:"access_token"`
	AccessExpiresAt  time.Time `json:"access_expires_at"`
	RefreshToken     string    `json:"refresh_token"`
	RefreshExpiresAt time.Time `json:"refresh_expires_at"`
}

func (h *Handler) requestCode(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.Decode[phoneRequest](r)
	if err != nil {
		return err
	}
	resendAfter, err := h.service.RequestCode(r.Context(), in.e164, h.clientIP(r))
	if err != nil {
		return mapError(w, err)
	}
	return httpx.JSON(w, http.StatusAccepted, codeRequestedResponse{ResendAfterSeconds: seconds(resendAfter)})
}

func (h *Handler) verifyCode(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.Decode[verifyRequest](r)
	if err != nil {
		return err
	}
	session, err := h.service.VerifyCode(r.Context(), in.e164, in.Code)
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
		return &httpx.Error{Status: http.StatusTooManyRequests, Code: httpx.CodeRateLimited, Message: "too many code requests"}
	case errors.Is(err, ErrCodeInvalid):
		return &httpx.Error{Status: http.StatusUnauthorized, Code: httpx.CodeOTPInvalid, Message: "code does not match"}
	case errors.Is(err, ErrCodeExpired):
		return &httpx.Error{Status: http.StatusUnauthorized, Code: httpx.CodeOTPExpired, Message: "no valid code; request a new one"}
	case errors.Is(err, ErrCodeLocked):
		return &httpx.Error{Status: http.StatusTooManyRequests, Code: httpx.CodeOTPLocked, Message: "too many wrong codes; request a new one"}
	case errors.Is(err, ErrRefreshInvalid):
		return &httpx.Error{Status: http.StatusUnauthorized, Code: httpx.CodeRefreshInvalid, Message: "sign in again"}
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
