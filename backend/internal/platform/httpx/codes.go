package httpx

// The API error codes, all in one place. The mobile app maps each one; a code is never reused.
const (
	CodeMalformedRequest      = "malformed_request"
	CodeValidationFailed      = "validation_failed"
	CodeUnauthorized          = "unauthorized"
	CodeNotFound              = "not_found"
	CodeMethodNotAllowed      = "method_not_allowed"
	CodeRateLimited           = "rate_limited"
	CodeDeviceUnknown         = "device_unknown"
	CodeRefreshInvalid        = "refresh_invalid"
	CodeInternal              = "internal"
	CodeDependencyUnavailable = "dependency_unavailable"
)
