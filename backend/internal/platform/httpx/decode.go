package httpx

import (
	"encoding/json/v2"
	"errors"
	"io"
	"net"
	"net/http"
	"net/netip"
	"strings"
)

const maxBodyBytes = 1 << 20

type validator interface {
	Validate() error
}

var errMalformed = &Error{Status: http.StatusBadRequest, Code: CodeMalformedRequest, Message: "request body is not valid JSON for this endpoint"}

// The one place request bodies are read, so unknown members, duplicate keys and bad UTF-8 are refused everywhere.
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

// ClientIP trusts header only as a single IP address, which is how the platform proxy sets it. Any
// other shape means a client tampered with it, and the socket address is used instead.
func ClientIP(header string) func(*http.Request) string {
	return func(r *http.Request) string {
		if header != "" {
			if values := r.Header.Values(header); len(values) == 1 {
				if ip, err := netip.ParseAddr(strings.TrimSpace(values[0])); err == nil {
					return ip.Unmap().String()
				}
			}
		}
		return remoteHost(r)
	}
}

func remoteHost(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}
