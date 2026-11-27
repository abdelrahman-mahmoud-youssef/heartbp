package httpx

import (
	"encoding/json/v2"
	"errors"
	"io"
	"net"
	"net/http"
	"strings"
)

const maxBodyBytes = 1 << 20

type validator interface {
	Validate() error
}

var errMalformed = &Error{Status: http.StatusBadRequest, Code: CodeMalformedRequest, Message: "request body is not valid JSON for this endpoint"}

// The one place request bodies are read: unknown members, duplicate keys and invalid UTF-8 are
// rejected, then the request validates itself once.
func Decode[T any, PT interface {
	*T
	validator
}](r *http.Request) (T, error) {
	var v T
	if err := json.UnmarshalRead(io.LimitReader(r.Body, maxBodyBytes), &v, json.RejectUnknownMembers(true)); err != nil {
		return v, errMalformed
	}
	if err := PT(&v).Validate(); err != nil {
		var apiErr *Error
		if errors.As(err, &apiErr) {
			return v, apiErr
		}
		return v, &Error{Status: http.StatusUnprocessableEntity, Code: CodeValidationFailed, Message: err.Error()}
	}
	return v, nil
}

func ValidationError(fields map[string]string) *Error {
	return &Error{Status: http.StatusUnprocessableEntity, Code: CodeValidationFailed, Message: "request failed validation", Fields: fields}
}

// Only the last X-Forwarded-For entry is trusted: the edge proxy appends it, while earlier entries are client-supplied.
func ClientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		parts := strings.Split(xff, ",")
		return strings.TrimSpace(parts[len(parts)-1])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
