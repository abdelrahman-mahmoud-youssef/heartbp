package config

import (
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Config struct {
	Port string
	Env  string
	// Empty means the socket address is the client: nothing in front of the API is trusted.
	ClientIPHeader string
	Database       *pgxpool.Config
	OTPKey         []byte
	Sender         Sender
	Auth           AuthLimits
	Sync           SyncLimits
}

type Sender struct {
	Kind     string
	WhatsApp WhatsApp
}

type WhatsApp struct {
	AccessToken      string
	PhoneNumberID    string
	TemplateName     string
	TemplateLanguage string
}

// Every sign-in limit, in one place. Only IPMaxRequests can be overridden, through AUTH_IP_MAX_REQUESTS.
type AuthLimits struct {
	CodeLifetime         time.Duration
	CodeMaxAttempts      int
	ResendCooldown       time.Duration
	PhoneWindow          time.Duration
	PhoneMaxRequests     int
	IPWindow             time.Duration
	IPMaxRequests        int
	AccessTokenLifetime  time.Duration
	RefreshTokenLifetime time.Duration
	RefreshReuseGrace    time.Duration
	SendsPerHour         int
	SendCapWindow        time.Duration
	CodeRecordRetention  time.Duration
	ScrubbedRetention    time.Duration
}

func DefaultAuthLimits() AuthLimits {
	return AuthLimits{
		CodeLifetime:         10 * time.Minute,
		CodeMaxAttempts:      5,
		ResendCooldown:       60 * time.Second,
		PhoneWindow:          time.Hour,
		PhoneMaxRequests:     5,
		IPWindow:             time.Hour,
		IPMaxRequests:        200,
		AccessTokenLifetime:  15 * time.Minute,
		RefreshTokenLifetime: 30 * 24 * time.Hour,
		RefreshReuseGrace:    60 * time.Second,
		SendsPerHour:         500,
		SendCapWindow:        time.Hour,
		CodeRecordRetention:  24 * time.Hour,
		ScrubbedRetention:    30 * 24 * time.Hour,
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
	EnvDevelopment = "development"
	EnvStaging     = "staging"
	EnvProduction  = "production"

	SenderWhatsApp = "whatsapp"
	SenderConsole  = "console"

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

	if raw, ok := os.LookupEnv("AUTH_IP_MAX_REQUESTS"); ok {
		if n, err := strconv.Atoi(raw); err != nil || n < 1 || n > maxIPRequests {
			add(fmt.Errorf("AUTH_IP_MAX_REQUESTS must be a whole number from 1 to %d", maxIPRequests))
		} else {
			cfg.Auth.IPMaxRequests = n
		}
	}

	cfg.Env, err = required("APP_ENV")
	add(err)
	if err == nil && cfg.Env != EnvDevelopment && cfg.Env != EnvStaging && cfg.Env != EnvProduction {
		add(errors.New("APP_ENV must be development, staging or production"))
	}

	key, err := required("OTP_HMAC_KEY")
	add(err)
	if err == nil {
		if cfg.OTPKey, err = hex.DecodeString(key); err != nil || len(cfg.OTPKey) < 32 {
			add(errors.New("OTP_HMAC_KEY must be at least 32 bytes, hex-encoded"))
		}
	}

	cfg.Sender.Kind, err = required("OTP_SENDER")
	add(err)
	switch {
	case err != nil:
	case cfg.Sender.Kind == SenderConsole:
		if cfg.Env != EnvDevelopment {
			add(errors.New("OTP_SENDER=console is allowed only when APP_ENV=development"))
		}
	case cfg.Sender.Kind == SenderWhatsApp:
		w := &cfg.Sender.WhatsApp
		for name, dst := range map[string]*string{
			"WHATSAPP_ACCESS_TOKEN":      &w.AccessToken,
			"WHATSAPP_PHONE_NUMBER_ID":   &w.PhoneNumberID,
			"WHATSAPP_TEMPLATE_NAME":     &w.TemplateName,
			"WHATSAPP_TEMPLATE_LANGUAGE": &w.TemplateLanguage,
		} {
			*dst, err = required(name)
			add(err)
		}
	default:
		add(errors.New("OTP_SENDER must be whatsapp or console"))
	}

	if len(errs) > 0 {
		return Config{}, errors.Join(errs...)
	}
	return cfg, nil
}

func required(key string) (string, error) {
	v, ok := os.LookupEnv(key)
	if !ok || v == "" {
		return "", fmt.Errorf("missing required environment variable %s", key)
	}
	return v, nil
}
