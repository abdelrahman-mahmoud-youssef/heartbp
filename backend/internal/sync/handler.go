package sync

import (
	"log/slog"
	"net/http"
	"strconv"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/httpx"
)

type Handler struct {
	service *Service
	auth    *auth.Handler
	logger  *slog.Logger
}

func NewHandler(service *Service, authHandler *auth.Handler, logger *slog.Logger) *Handler {
	return &Handler{service: service, auth: authHandler, logger: logger}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.Handle("POST /v1/sync/push", h.auth.Require(httpx.Handle(h.logger, h.push)))
	mux.Handle("GET /v1/sync/pull", h.auth.Require(httpx.Handle(h.logger, h.pull)))
}

type pushResponse struct {
	Results []PushResult `json:"results"`
}

func (h *Handler) push(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.Decode[pushRequest](r)
	if err != nil {
		return err
	}
	if len(in.Changes) > h.service.limits.MaxPushChanges {
		return httpx.ValidationError(map[string]string{"changes": "too_many"})
	}
	results, err := h.service.Push(r.Context(), auth.PatientID(r.Context()), in.Changes)
	if err != nil {
		return err
	}
	return httpx.JSON(w, http.StatusOK, pushResponse{Results: results})
}

func (h *Handler) pull(w http.ResponseWriter, r *http.Request) error {
	var since int64
	if raw := r.URL.Query().Get("since"); raw != "" {
		n, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || n < 0 {
			return httpx.ValidationError(map[string]string{"since": "invalid"})
		}
		since = n
	}
	page, err := h.service.Pull(r.Context(), auth.PatientID(r.Context()), since)
	if err != nil {
		return err
	}
	return httpx.JSON(w, http.StatusOK, page)
}
