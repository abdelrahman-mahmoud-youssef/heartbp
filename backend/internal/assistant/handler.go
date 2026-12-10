package assistant

import (
	"encoding/json/v2"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"time"
	"unicode/utf8"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/httpx"
)

type Handler struct {
	chat   *Chat
	auth   *auth.Handler
	logger *slog.Logger
}

func NewHandler(chat *Chat, authHandler *auth.Handler, logger *slog.Logger) *Handler {
	return &Handler{chat: chat, auth: authHandler, logger: logger}
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.Handle("GET /v1/assistant", h.auth.Require(httpx.Handle(h.logger, h.status)))
	mux.Handle("POST /v1/assistant/consent", h.auth.Require(httpx.Handle(h.logger, h.consentOn)))
	mux.Handle("DELETE /v1/assistant/consent", h.auth.Require(httpx.Handle(h.logger, h.consentOff)))
	mux.Handle("POST /v1/assistant/messages", h.auth.Require(httpx.Handle(h.logger, h.message)))
}

func (h *Handler) status(w http.ResponseWriter, r *http.Request) error {
	s, err := h.chat.Status(r.Context())
	if err != nil {
		return err
	}
	return httpx.JSON(w, http.StatusOK, s)
}

func (h *Handler) consentOn(w http.ResponseWriter, r *http.Request) error {
	if err := h.chat.SetConsent(r.Context(), true); err != nil {
		return err
	}
	return h.status(w, r)
}

func (h *Handler) consentOff(w http.ResponseWriter, r *http.Request) error {
	if err := h.chat.SetConsent(r.Context(), false); err != nil {
		return err
	}
	return h.status(w, r)
}

type messageRequest struct {
	Message  string `json:"message"`
	Language string `json:"language"`
	History  []Turn `json:"history"`
}

func (r *messageRequest) Validate() error {
	fields := map[string]string{}
	if r.Message == "" {
		fields["message"] = "required"
	}
	if r.Language != "ar" && r.Language != "en" {
		fields["language"] = "invalid"
	}
	if slices.ContainsFunc(r.History, func(t Turn) bool { return (t.Role != RoleUser && t.Role != RoleAssistant) || t.Text == "" }) {
		fields["history"] = "invalid"
	}
	if len(fields) > 0 {
		return httpx.ValidationError(fields)
	}
	return nil
}

// within checks the lengths the configuration allows; history from the app is the patient's own record of
// the chat, so it is only trimmed and bounded, never trusted with tool results.
func (h *Handler) within(in messageRequest) error {
	cfg := h.chat.cfg
	tooLong := func(t string) bool { return utf8.RuneCountInString(t) > cfg.MaxMessageChars }
	switch {
	case tooLong(in.Message):
		return httpx.ValidationError(map[string]string{"message": "too_long"})
	case len(in.History) > cfg.MaxHistoryTurns || slices.ContainsFunc(in.History, func(t Turn) bool { return tooLong(t.Text) }):
		return httpx.ValidationError(map[string]string{"history": "too_long"})
	}
	return nil
}

var (
	errUnavailable = &httpx.Error{Status: http.StatusServiceUnavailable, Code: httpx.CodeAssistantUnavailable, Message: "the assistant is not available"}
	errDailyLimit  = &httpx.Error{Status: http.StatusTooManyRequests, Code: httpx.CodeAssistantDailyLimit, Message: "the daily message limit is reached"}
	errCostCap     = &httpx.Error{Status: http.StatusServiceUnavailable, Code: httpx.CodeAssistantBusy, Message: "the assistant is busy today"}
)

type stream struct {
	w  http.ResponseWriter
	rc *http.ResponseController
}

func startStream(w http.ResponseWriter) *stream {
	rc := http.NewResponseController(w)
	_ = rc.SetWriteDeadline(time.Time{})
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	return &stream{w: w, rc: rc}
}

func (s *stream) emit(e Event) {
	b, _ := json.Marshal(e)
	_, _ = fmt.Fprintf(s.w, "data: %s\n\n", b)
	_ = s.rc.Flush()
}

func (h *Handler) message(w http.ResponseWriter, r *http.Request) error {
	in, err := httpx.Decode[messageRequest](r)
	if err != nil {
		return err
	}
	if err := h.within(in); err != nil {
		return err
	}
	if flags := h.chat.safety.RedFlags(in.Message); len(flags) > 0 {
		s := startStream(w)
		s.emit(Event{Type: "emergency", RedFlags: flags})
		s.emit(Event{Type: "done"})
		h.logger.InfoContext(r.Context(), "assistant message", "outcome", "emergency", "red_flags", len(flags))
		return nil
	}
	admission, err := h.chat.Admit(r.Context())
	switch {
	case errors.Is(err, ErrUnavailable):
		return errUnavailable
	case errors.Is(err, ErrDailyLimit):
		return errDailyLimit
	case errors.Is(err, ErrCostCap):
		return errCostCap
	case err != nil:
		return err
	}
	s := startStream(w)
	h.chat.Answer(r.Context(), admission, in.History, in.Message, in.Language, s.emit)
	s.emit(Event{Type: "done"})
	return nil
}
