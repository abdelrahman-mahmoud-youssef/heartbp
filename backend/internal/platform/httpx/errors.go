package httpx

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/logging"
)

type Error struct {
	Status  int
	Code    string
	Message string
	Fields  map[string]string
}

func (e *Error) Error() string {
	return e.Code + ": " + e.Message
}

type errorBody struct {
	Error errorPayload `json:"error"`
}

type errorPayload struct {
	Code      string            `json:"code"`
	Message   string            `json:"message"`
	Fields    map[string]string `json:"fields"`
	RequestID string            `json:"request_id"`
}

var errInternal = &Error{Status: http.StatusInternalServerError, Code: CodeInternal, Message: "internal server error"}

type HandlerFunc func(w http.ResponseWriter, r *http.Request) error

func Handle(logger *slog.Logger, fn HandlerFunc) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rec := &statusRecorder{ResponseWriter: w}
		err := fn(rec, r)
		if err == nil {
			return
		}
		if rec.status != 0 {
			logError(r, logger, "error after response started", err)
			panic(http.ErrAbortHandler)
		}
		WriteError(w, r, logger, err)
	})
}

func WriteError(w http.ResponseWriter, r *http.Request, logger *slog.Logger, err error) {
	var apiErr *Error
	if !errors.As(err, &apiErr) {
		logError(r, logger, "unhandled error", err)
		apiErr = errInternal
	}
	body := errorBody{Error: errorPayload{
		Code:      apiErr.Code,
		Message:   apiErr.Message,
		Fields:    apiErr.Fields,
		RequestID: logging.RequestID(r.Context()),
	}}
	if err := JSON(w, apiErr.Status, body); err != nil {
		logger.ErrorContext(r.Context(), "write error response", "error", err.Error())
	}
}

// A Postgres error message can quote the rejected input, which may be health data.
func logError(r *http.Request, logger *slog.Logger, msg string, err error) {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		logger.ErrorContext(r.Context(), msg, "route", r.Pattern, "sqlstate", pgErr.Code, "constraint", pgErr.ConstraintName)
		return
	}
	logger.ErrorContext(r.Context(), msg, "route", r.Pattern, "error", err.Error())
}
