package health

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/httpx"
)

const pingTimeout = 2 * time.Second

type Handler struct {
	pool   *pgxpool.Pool
	logger *slog.Logger
}

func NewHandler(pool *pgxpool.Pool, logger *slog.Logger) *Handler {
	return &Handler{pool: pool, logger: logger}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.Handle("GET /healthz", httpx.Handle(h.logger, h.live))
	mux.Handle("GET /readyz", httpx.Handle(h.logger, h.ready))
}

type status struct {
	Status string `json:"status"`
}

func (h *Handler) live(w http.ResponseWriter, _ *http.Request) error {
	return httpx.JSON(w, http.StatusOK, status{Status: "ok"})
}

func (h *Handler) ready(w http.ResponseWriter, r *http.Request) error {
	ctx, cancel := context.WithTimeout(r.Context(), pingTimeout)
	defer cancel()
	if err := h.pool.Ping(ctx); err != nil {
		h.logger.WarnContext(r.Context(), "readiness check failed", "error", err.Error())
		return &httpx.Error{Status: http.StatusServiceUnavailable, Code: httpx.CodeDependencyUnavailable, Message: "database unavailable"}
	}
	return httpx.JSON(w, http.StatusOK, status{Status: "ready"})
}
