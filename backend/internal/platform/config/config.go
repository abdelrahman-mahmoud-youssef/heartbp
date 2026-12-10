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
	Assistant    AssistantConfig
}

// The in-app assistant. Provider empty means off: the API starts and the app shows the assistant as unavailable.
type AssistantConfig struct {
	Provider         string
	APIKey           string
	BaseURL          string
	Model            string
	DailyMessages    int
	DailyCostCapUSD  float64
	InputUSDPerMTok  float64
	OutputUSDPerMTok float64
	MaxToolSteps     int
	RequestTimeout   time.Duration
	TotalTimeout     time.Duration
	MaxTokens        int
	MaxHistoryTurns  int
	MaxMessageChars  int
}

func DefaultAssistantConfig() AssistantConfig {
	return AssistantConfig{
		DailyMessages:    20,
		DailyCostCapUSD:  10,
		InputUSDPerMTok:  2,
		OutputUSDPerMTok: 10,
		MaxToolSteps:     4,
		RequestTimeout:   30 * time.Second,
		TotalTimeout:     90 * time.Second,
		MaxTokens:        800,
		MaxHistoryTurns:  12,
		MaxMessageChars:  2000,
	}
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
	cfg := Config{Auth: DefaultAuthLimits(), Sync: DefaultSyncLimits(), Assistant: DefaultAssistantConfig()}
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

	add(loadAssistant(&cfg.Assistant))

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

func loadAssistant(a *AssistantConfig) error {
	var errs []error
	a.Provider = os.Getenv("ASSISTANT_PROVIDER")
	a.Model = os.Getenv("ASSISTANT_MODEL")
	switch a.Provider {
	case "", "fake":
	case "anthropic", "openai_compatible":
		if a.APIKey = os.Getenv("ASSISTANT_API_KEY"); a.APIKey == "" {
			errs = append(errs, fmt.Errorf("ASSISTANT_API_KEY is required when ASSISTANT_PROVIDER is %s", a.Provider))
		}
	default:
		errs = append(errs, errors.New("ASSISTANT_PROVIDER must be empty, anthropic, openai_compatible or fake"))
	}
	switch a.Provider {
	case "anthropic":
		if a.Model == "" {
			a.Model = "claude-sonnet-5-5"
		}
	case "openai_compatible":
		// Free tiers by default: Groq's endpoint, and no per-token price unless one is set.
		a.BaseURL, a.InputUSDPerMTok, a.OutputUSDPerMTok = "https://api.groq.com/openai/v1", 0, 0
		if raw := os.Getenv("ASSISTANT_BASE_URL"); raw != "" {
			if u, err := url.Parse(raw); err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
				errs = append(errs, errors.New("ASSISTANT_BASE_URL must be an http or https URL"))
			} else {
				a.BaseURL = raw
			}
		}
		if a.Model == "" {
			errs = append(errs, errors.New("ASSISTANT_MODEL is required when ASSISTANT_PROVIDER is openai_compatible"))
		}
	}
	for name, dst := range map[string]*int{
		"ASSISTANT_DAILY_MESSAGES":    &a.DailyMessages,
		"ASSISTANT_MAX_TOOL_STEPS":    &a.MaxToolSteps,
		"ASSISTANT_MAX_TOKENS":        &a.MaxTokens,
		"ASSISTANT_MAX_HISTORY_TURNS": &a.MaxHistoryTurns,
		"ASSISTANT_MAX_MESSAGE_CHARS": &a.MaxMessageChars,
	} {
		if raw, ok := os.LookupEnv(name); ok {
			if n, err := strconv.Atoi(raw); err != nil || n < 1 || n > 100000 {
				errs = append(errs, fmt.Errorf("%s must be a whole number from 1 to 100000", name))
			} else {
				*dst = n
			}
		}
	}
	for name, dst := range map[string]*float64{
		"ASSISTANT_DAILY_COST_CAP_USD":  &a.DailyCostCapUSD,
		"ASSISTANT_INPUT_USD_PER_MTOK":  &a.InputUSDPerMTok,
		"ASSISTANT_OUTPUT_USD_PER_MTOK": &a.OutputUSDPerMTok,
	} {
		if raw, ok := os.LookupEnv(name); ok {
			if f, err := strconv.ParseFloat(raw, 64); err != nil || f < 0 || f > 100000 {
				errs = append(errs, fmt.Errorf("%s must be a number from 0 to 100000", name))
			} else {
				*dst = f
			}
		}
	}
	for name, dst := range map[string]*time.Duration{
		"ASSISTANT_REQUEST_TIMEOUT_SECONDS": &a.RequestTimeout,
		"ASSISTANT_TOTAL_TIMEOUT_SECONDS":   &a.TotalTimeout,
	} {
		if raw, ok := os.LookupEnv(name); ok {
			if n, err := strconv.Atoi(raw); err != nil || n < 1 || n > 600 {
				errs = append(errs, fmt.Errorf("%s must be a whole number of seconds from 1 to 600", name))
			} else {
				*dst = time.Duration(n) * time.Second
			}
		}
	}
	return errors.Join(errs...)
}
