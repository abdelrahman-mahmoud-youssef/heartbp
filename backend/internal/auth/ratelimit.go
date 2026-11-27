package auth

import (
	"time"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
)

type requestHistory struct {
	PhoneCount   int64
	IPCount      int64
	LastForPhone *time.Time
}

// Returns how long the caller must wait, or zero when a new code may be sent now.
func waitBeforeRequest(h requestHistory, now time.Time, limits config.AuthLimits) time.Duration {
	var wait time.Duration
	if h.LastForPhone != nil {
		if d := h.LastForPhone.Add(limits.ResendCooldown).Sub(now); d > wait {
			wait = d
		}
	}
	if h.PhoneCount >= int64(limits.PhoneMaxRequests) && limits.PhoneWindow > wait {
		wait = limits.PhoneWindow
	}
	if h.IPCount >= int64(limits.IPMaxRequests) && limits.IPWindow > wait {
		wait = limits.IPWindow
	}
	return wait
}
