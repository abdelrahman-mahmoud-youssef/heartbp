package httpx

// The API error codes, all in one place. The mobile app maps each one; a code is never reused.
const (
	CodeMalformedRequest            = "malformed_request"
	CodeValidationFailed            = "validation_failed"
	CodeUnauthorized                = "unauthorized"
	CodeNotFound                    = "not_found"
	CodeMethodNotAllowed            = "method_not_allowed"
	CodeRateLimited                 = "rate_limited"
	CodeDeviceUnknown               = "device_unknown"
	CodeLinkCodeInvalid             = "link_code_invalid"
	CodeCurrentDevice               = "current_device"
	CodeRefreshInvalid              = "refresh_invalid"
	CodeAuthorizationRequestInvalid = "authorization_request_invalid"
	CodeAssistantUnavailable        = "assistant_unavailable"
	CodeAssistantDailyLimit         = "assistant_daily_limit"
	CodeAssistantBusy               = "assistant_busy"
	CodeInternal                    = "internal"
	CodeDependencyUnavailable       = "dependency_unavailable"
)
