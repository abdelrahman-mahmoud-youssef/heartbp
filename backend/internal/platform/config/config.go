package config

import (
	"encoding/hex"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Config struct {
	Port string
	// Empty means the socket address is the client: nothing in front of the API is trusted.
	ClientIPHeader string
	// Browser origins allowed to call the API, compared exactly. Empty turns CORS off.
	CORSOrigins []string
	Database    *pgxpool.Config
	AuthKey     []byte
	Auth        AuthLimits
	Sync        SyncLimits
	// The API's and the web app's public origins. The OAuth server and /mcp are served only when both are set.
	PublicAPIURL string
	PublicWebURL string
}

func (c Config) MCPEnabled() bool {
	return c.PublicAPIURL != "" && c.PublicWebURL != ""
}

// Every sign-in limit, in one place. The per-IP limits can be overridden through the environment.
type AuthLimits struct {
	IPWindow              time.Duration
	RegisterIPMaxRequests int
	SessionIPMaxRequests  int
	LinkIPMaxRequests     int
	OAuthIPMaxRequests    int
	MCPAccountMaxRequests int
	OAuthRequestLifetime  time.Duration
	OAuthCodeLifetime     time.Duration
	LinkCodeLifetime      time.Duration
	LinkCodeMaxAttempts   int
	AccessTokenLifetime   time.Duration
	RefreshTokenLifetime  time.Duration
	RefreshReuseGrace     time.Duration
}

// Mobile carriers put many patients behind one address, so the per-IP limits stay generous.
func DefaultAuthLimits() AuthLimits {
	return AuthLimits{
		IPWindow:              time.Hour,
		RegisterIPMaxRequests: 200,
		SessionIPMaxRequests:  200,
		LinkIPMaxRequests:     200,
		OAuthIPMaxRequests:    200,
		MCPAccountMaxRequests: 600,
		OAuthRequestLifetime:  10 * time.Minute,
		OAuthCodeLifetime:     2 * time.Minute,
		LinkCodeLifetime:      10 * time.Minute,
		LinkCodeMaxAttempts:   5,
		AccessTokenLifetime:   15 * time.Minute,
		RefreshTokenLifetime:  30 * 24 * time.Hour,
		RefreshReuseGrace:     60 * time.Second,
	}
}

type SyncLimits struct {
	MaxPushChanges int
	PullPageSize   int32
}

func DefaultSyncLimits() SyncLimits {
	return SyncLimits{MaxPushChanges: 500, PullPageSize: 500}
}

const (
	RailwayClientIPHeader = "X-Real-IP"

	maxIPRequests = 100000
)

// Error messages name the variable only: values can hold credentials.
func Load() (Config, error) {
	cfg := Config{Auth: DefaultAuthLimits(), Sync: DefaultSyncLimits()}
	var errs []error
	add := func(err error) {
		if err != nil {
			errs = append(errs, err)
		}
	}

	port, err := required("PORT")
	add(err)
	if err == nil {
		if n, err := strconv.Atoi(port); err != nil || n < 1 || n > 65535 {
			add(errors.New("PORT must be a port number from 1 to 65535"))
		} else {
			cfg.Port = port
		}
	}

	dsn, err := required("DATABASE_URL")
	add(err)
	if err == nil {
		if cfg.Database, err = pgxpool.ParseConfig(dsn); err != nil {
			add(errors.New("DATABASE_URL is not a valid Postgres connection string"))
		}
	}

	// Railway sets RAILWAY_ENVIRONMENT_ID in every deployment, and its edge proxy sets X-Real-IP.
	if os.Getenv("RAILWAY_ENVIRONMENT_ID") != "" {
		cfg.ClientIPHeader = RailwayClientIPHeader
	}

	for name, dst := range map[string]*int{
		"AUTH_REGISTER_IP_MAX_REQUESTS": &cfg.Auth.RegisterIPMaxRequests,
		"AUTH_SESSION_IP_MAX_REQUESTS":  &cfg.Auth.SessionIPMaxRequests,
		"AUTH_LINK_IP_MAX_REQUESTS":     &cfg.Auth.LinkIPMaxRequests,
		"AUTH_OAUTH_IP_MAX_REQUESTS":    &cfg.Auth.OAuthIPMaxRequests,
		"MCP_ACCOUNT_MAX_REQUESTS":      &cfg.Auth.MCPAccountMaxRequests,
	} {
		if raw, ok := os.LookupEnv(name); ok {
			if n, err := strconv.Atoi(raw); err != nil || n < 1 || n > maxIPRequests {
				add(fmt.Errorf("%s must be a whole number from 1 to %d", name, maxIPRequests))
			} else {
				*dst = n
			}
		}
	}

	if raw := os.Getenv("CORS_ALLOWED_ORIGINS"); raw != "" {
		for origin := range strings.SplitSeq(raw, ",") {
			origin = strings.TrimSpace(origin)
			if !isOrigin(origin) {
				add(errors.New("CORS_ALLOWED_ORIGINS must be a comma-separated list of origins like https://app.example.com, with no path and no wildcard"))
				break
			}
			cfg.CORSOrigins = append(cfg.CORSOrigins, origin)
		}
	}

	for name, dst := range map[string]*string{"PUBLIC_API_URL": &cfg.PublicAPIURL, "PUBLIC_WEB_URL": &cfg.PublicWebURL} {
		if raw := os.Getenv(name); raw != "" {
			if !isOrigin(raw) {
				add(fmt.Errorf("%s must be an origin like https://api.example.com, with no path", name))
			} else {
				*dst = raw
			}
		}
	}

	key, err := required("AUTH_HMAC_KEY")
	add(err)
	if err == nil {
		if cfg.AuthKey, err = hex.DecodeString(key); err != nil || len(cfg.AuthKey) < 32 {
			add(errors.New("AUTH_HMAC_KEY must be at least 32 bytes, hex-encoded"))
		}
	}

	if len(errs) > 0 {
		return Config{}, errors.Join(errs...)
	}
	return cfg, nil
}

func isOrigin(value string) bool {
	u, err := url.Parse(value)
	return err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" &&
		!strings.Contains(u.Host, "*") && u.Path == "" && u.RawQuery == "" && u.Fragment == "" && u.User == nil &&
		u.String() == value
}

func required(key string) (string, error) {
	v, ok := os.LookupEnv(key)
	if !ok || v == "" {
		return "", fmt.Errorf("missing required environment variable %s", key)
	}
	return v, nil
}
