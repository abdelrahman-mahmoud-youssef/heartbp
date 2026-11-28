package config

import (
	"os"
	"strings"
	"testing"
)

const secret = "s3cr3t-value"

var keys = []string{
	"PORT", "DATABASE_URL", "APP_ENV", "OTP_HMAC_KEY", "OTP_SENDER",
	"WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_TEMPLATE_NAME", "WHATSAPP_TEMPLATE_LANGUAGE",
	"RAILWAY_ENVIRONMENT_ID", "AUTH_IP_MAX_REQUESTS",
}

func validEnv() map[string]string {
	return map[string]string{
		"PORT":         "8080",
		"DATABASE_URL": "postgres://heartbp:" + secret + "@localhost:5432/heartbp",
		"APP_ENV":      "development",
		"OTP_HMAC_KEY": strings.Repeat("ab", 32),
		"OTP_SENDER":   "console",
	}
}

func with(changes map[string]string) map[string]string {
	env := validEnv()
	for k, v := range changes {
		env[k] = v
	}
	return env
}

func setEnv(t *testing.T, env map[string]string) {
	t.Helper()
	for _, k := range keys {
		t.Setenv(k, "")
		if v, ok := env[k]; ok {
			t.Setenv(k, v)
		} else {
			_ = os.Unsetenv(k)
		}
	}
}

func TestLoad(t *testing.T) {
	whatsapp := with(map[string]string{
		"APP_ENV":                    "production",
		"OTP_SENDER":                 "whatsapp",
		"WHATSAPP_ACCESS_TOKEN":      secret,
		"WHATSAPP_PHONE_NUMBER_ID":   "1234567890",
		"WHATSAPP_TEMPLATE_NAME":     "verification_code",
		"WHATSAPP_TEMPLATE_LANGUAGE": "ar",
	})

	tests := []struct {
		name     string
		env      map[string]string
		wantErrs []string
	}{
		{name: "development with the console sender", env: validEnv()},
		{name: "production with the WhatsApp sender", env: whatsapp},
		{
			name: "nothing set",
			env:  map[string]string{},
			wantErrs: []string{
				"missing required environment variable PORT",
				"missing required environment variable DATABASE_URL",
				"missing required environment variable APP_ENV",
				"missing required environment variable OTP_HMAC_KEY",
				"missing required environment variable OTP_SENDER",
			},
		},
		{
			name:     "console sender outside development",
			env:      with(map[string]string{"APP_ENV": "production"}),
			wantErrs: []string{"OTP_SENDER=console is allowed only when APP_ENV=development"},
		},
		{
			name:     "console sender in staging",
			env:      with(map[string]string{"APP_ENV": "staging"}),
			wantErrs: []string{"OTP_SENDER=console is allowed only when APP_ENV=development"},
		},
		{
			name: "WhatsApp sender without its settings",
			env:  with(map[string]string{"OTP_SENDER": "whatsapp"}),
			wantErrs: []string{
				"missing required environment variable WHATSAPP_ACCESS_TOKEN",
				"missing required environment variable WHATSAPP_PHONE_NUMBER_ID",
				"missing required environment variable WHATSAPP_TEMPLATE_NAME",
				"missing required environment variable WHATSAPP_TEMPLATE_LANGUAGE",
			},
		},
		{
			name:     "unknown sender",
			env:      with(map[string]string{"OTP_SENDER": "sms"}),
			wantErrs: []string{"OTP_SENDER must be whatsapp or console"},
		},
		{
			name:     "unknown environment",
			env:      with(map[string]string{"APP_ENV": "prod"}),
			wantErrs: []string{"APP_ENV must be development, staging or production"},
		},
		{
			name:     "short HMAC key",
			env:      with(map[string]string{"OTP_HMAC_KEY": "abcd"}),
			wantErrs: []string{"OTP_HMAC_KEY must be at least 32 bytes, hex-encoded"},
		},
		{
			name:     "HMAC key that is not hex",
			env:      with(map[string]string{"OTP_HMAC_KEY": secret + strings.Repeat("z", 64)}),
			wantErrs: []string{"OTP_HMAC_KEY must be at least 32 bytes, hex-encoded"},
		},
		{
			name:     "IP limit not a number",
			env:      with(map[string]string{"AUTH_IP_MAX_REQUESTS": secret}),
			wantErrs: []string{"AUTH_IP_MAX_REQUESTS must be a whole number from 1 to 100000"},
		},
		{
			name:     "IP limit of zero",
			env:      with(map[string]string{"AUTH_IP_MAX_REQUESTS": "0"}),
			wantErrs: []string{"AUTH_IP_MAX_REQUESTS must be a whole number from 1 to 100000"},
		},
		{
			name:     "IP limit set but empty",
			env:      with(map[string]string{"AUTH_IP_MAX_REQUESTS": ""}),
			wantErrs: []string{"AUTH_IP_MAX_REQUESTS must be a whole number from 1 to 100000"},
		},
		{
			name:     "port not a number",
			env:      with(map[string]string{"PORT": secret}),
			wantErrs: []string{"PORT must be a port number from 1 to 65535"},
		},
		{
			name:     "port out of range",
			env:      with(map[string]string{"PORT": "70000"}),
			wantErrs: []string{"PORT must be a port number from 1 to 65535"},
		},
		{
			name:     "invalid database url",
			env:      with(map[string]string{"DATABASE_URL": "postgres://heartbp:" + secret + "@localhost:notaport/heartbp"}),
			wantErrs: []string{"DATABASE_URL is not a valid Postgres connection string"},
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			setEnv(t, tc.env)

			cfg, err := Load()

			if len(tc.wantErrs) == 0 {
				if err != nil {
					t.Fatalf("Load() error = %v", err)
				}
				if cfg.Database == nil || len(cfg.OTPKey) != 32 || cfg.Auth != DefaultAuthLimits() || cfg.Sync != DefaultSyncLimits() {
					t.Fatalf("Load() = %+v", cfg)
				}
				return
			}
			if err == nil {
				t.Fatal("Load() error = nil")
			}
			for _, want := range tc.wantErrs {
				if !strings.Contains(err.Error(), want) {
					t.Errorf("error %q does not contain %q", err, want)
				}
			}
			if strings.Contains(err.Error(), secret) {
				t.Errorf("error %q leaks a value", err)
			}
		})
	}
}

func TestClientIPHeader(t *testing.T) {
	tests := []struct {
		name string
		env  map[string]string
		want string
	}{
		{name: "on a laptop nothing in front of the API is trusted", env: validEnv(), want: ""},
		{name: "on Railway the edge proxy's header is trusted", env: with(map[string]string{"RAILWAY_ENVIRONMENT_ID": "7c1e"}), want: "X-Real-IP"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			setEnv(t, tc.env)

			cfg, err := Load()
			if err != nil {
				t.Fatalf("Load() error = %v", err)
			}
			if cfg.ClientIPHeader != tc.want {
				t.Errorf("ClientIPHeader = %q, want %q", cfg.ClientIPHeader, tc.want)
			}
		})
	}
}

func TestIPMaxRequests(t *testing.T) {
	tests := []struct {
		name string
		env  map[string]string
		want int
	}{
		{name: "unset keeps the default", env: validEnv(), want: 200},
		{name: "set overrides it", env: with(map[string]string{"AUTH_IP_MAX_REQUESTS": "3"}), want: 3},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			setEnv(t, tc.env)

			cfg, err := Load()
			if err != nil {
				t.Fatalf("Load() error = %v", err)
			}
			if cfg.Auth.IPMaxRequests != tc.want {
				t.Errorf("IPMaxRequests = %d, want %d", cfg.Auth.IPMaxRequests, tc.want)
			}
		})
	}
}
