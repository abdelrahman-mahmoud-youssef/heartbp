package config

import (
	"os"
	"slices"
	"strings"
	"testing"
)

const secret = "s3cr3t-value"

var keys = []string{
	"PORT", "DATABASE_URL", "AUTH_HMAC_KEY", "RAILWAY_ENVIRONMENT_ID",
	"AUTH_REGISTER_IP_MAX_REQUESTS", "AUTH_SESSION_IP_MAX_REQUESTS", "AUTH_LINK_IP_MAX_REQUESTS",
	"CORS_ALLOWED_ORIGINS", "AUTH_OAUTH_IP_MAX_REQUESTS", "MCP_ACCOUNT_MAX_REQUESTS", "PUBLIC_API_URL", "PUBLIC_WEB_URL",
	"ASSISTANT_PROVIDER", "ASSISTANT_API_KEY", "ASSISTANT_MODEL", "ASSISTANT_DAILY_MESSAGES", "ASSISTANT_DAILY_COST_CAP_USD",
	"ASSISTANT_MAX_TOOL_STEPS", "ASSISTANT_REQUEST_TIMEOUT_SECONDS", "ASSISTANT_BASE_URL",
	"ASSISTANT_INPUT_USD_PER_MTOK", "ASSISTANT_OUTPUT_USD_PER_MTOK",
}

func validEnv() map[string]string {
	return map[string]string{
		"PORT":          "8080",
		"DATABASE_URL":  "postgres://heartbp:" + secret + "@localhost:5432/heartbp",
		"AUTH_HMAC_KEY": strings.Repeat("ab", 32),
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
	tests := []struct {
		name     string
		env      map[string]string
		wantErrs []string
	}{
		{name: "all required variables", env: validEnv()},
		{
			name: "nothing set",
			env:  map[string]string{},
			wantErrs: []string{
				"missing required environment variable PORT",
				"missing required environment variable DATABASE_URL",
				"missing required environment variable AUTH_HMAC_KEY",
			},
		},
		{
			name:     "short HMAC key",
			env:      with(map[string]string{"AUTH_HMAC_KEY": "abcd"}),
			wantErrs: []string{"AUTH_HMAC_KEY must be at least 32 bytes, hex-encoded"},
		},
		{
			name:     "HMAC key that is not hex",
			env:      with(map[string]string{"AUTH_HMAC_KEY": secret + strings.Repeat("z", 64)}),
			wantErrs: []string{"AUTH_HMAC_KEY must be at least 32 bytes, hex-encoded"},
		},
		{
			name:     "register IP limit not a number",
			env:      with(map[string]string{"AUTH_REGISTER_IP_MAX_REQUESTS": secret}),
			wantErrs: []string{"AUTH_REGISTER_IP_MAX_REQUESTS must be a whole number from 1 to 100000"},
		},
		{
			name:     "register IP limit of zero",
			env:      with(map[string]string{"AUTH_REGISTER_IP_MAX_REQUESTS": "0"}),
			wantErrs: []string{"AUTH_REGISTER_IP_MAX_REQUESTS must be a whole number from 1 to 100000"},
		},
		{
			name:     "register IP limit set but empty",
			env:      with(map[string]string{"AUTH_REGISTER_IP_MAX_REQUESTS": ""}),
			wantErrs: []string{"AUTH_REGISTER_IP_MAX_REQUESTS must be a whole number from 1 to 100000"},
		},
		{
			name:     "session IP limit not a number",
			env:      with(map[string]string{"AUTH_SESSION_IP_MAX_REQUESTS": secret}),
			wantErrs: []string{"AUTH_SESSION_IP_MAX_REQUESTS must be a whole number from 1 to 100000"},
		},
		{
			name:     "session IP limit of zero",
			env:      with(map[string]string{"AUTH_SESSION_IP_MAX_REQUESTS": "0"}),
			wantErrs: []string{"AUTH_SESSION_IP_MAX_REQUESTS must be a whole number from 1 to 100000"},
		},
		{
			name:     "session IP limit set but empty",
			env:      with(map[string]string{"AUTH_SESSION_IP_MAX_REQUESTS": ""}),
			wantErrs: []string{"AUTH_SESSION_IP_MAX_REQUESTS must be a whole number from 1 to 100000"},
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
				if cfg.Database == nil || len(cfg.AuthKey) != 32 || cfg.Auth != DefaultAuthLimits() || cfg.Sync != DefaultSyncLimits() {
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
		name                   string
		env                    map[string]string
		wantRegister, wantSess int
	}{
		{name: "unset keeps the defaults", env: validEnv(), wantRegister: 200, wantSess: 200},
		{name: "each overrides its own limit", env: with(map[string]string{"AUTH_REGISTER_IP_MAX_REQUESTS": "3", "AUTH_SESSION_IP_MAX_REQUESTS": "4"}), wantRegister: 3, wantSess: 4},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			setEnv(t, tc.env)

			cfg, err := Load()
			if err != nil {
				t.Fatalf("Load() error = %v", err)
			}
			if cfg.Auth.RegisterIPMaxRequests != tc.wantRegister || cfg.Auth.SessionIPMaxRequests != tc.wantSess {
				t.Errorf("limits = %d, %d; want %d, %d", cfg.Auth.RegisterIPMaxRequests, cfg.Auth.SessionIPMaxRequests, tc.wantRegister, tc.wantSess)
			}
		})
	}
}

func TestCORSOrigins(t *testing.T) {
	const message = "CORS_ALLOWED_ORIGINS must be a comma-separated list of origins"
	tests := []struct {
		name    string
		value   string
		want    []string
		wantErr bool
	}{
		{name: "unset turns CORS off", value: ""},
		{name: "one origin", value: "https://web.example.com", want: []string{"https://web.example.com"}},
		{name: "a list with a local port", value: "https://web.example.com, http://localhost:8081", want: []string{"https://web.example.com", "http://localhost:8081"}},
		{name: "a wildcard", value: "*", wantErr: true},
		{name: "a wildcard host", value: "https://*.example.com", wantErr: true},
		{name: "a path", value: "https://web.example.com/app", wantErr: true},
		{name: "a trailing slash", value: "https://web.example.com/", wantErr: true},
		{name: "no scheme", value: "web.example.com", wantErr: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			setEnv(t, with(map[string]string{"CORS_ALLOWED_ORIGINS": tc.value}))

			cfg, err := Load()

			if tc.wantErr {
				if err == nil || !strings.Contains(err.Error(), message) {
					t.Fatalf("Load() error = %v", err)
				}
				return
			}
			if err != nil {
				t.Fatalf("Load() error = %v", err)
			}
			if !slices.Equal(cfg.CORSOrigins, tc.want) {
				t.Errorf("CORSOrigins = %v, want %v", cfg.CORSOrigins, tc.want)
			}
		})
	}
}

func TestPublicURLs(t *testing.T) {
	tests := []struct {
		name        string
		env         map[string]string
		wantErr     bool
		wantEnabled bool
	}{
		{name: "unset keeps MCP off", env: validEnv()},
		{name: "one alone keeps MCP off", env: with(map[string]string{"PUBLIC_API_URL": "https://api.example.com"})},
		{name: "both turn MCP on", env: with(map[string]string{"PUBLIC_API_URL": "https://api.example.com", "PUBLIC_WEB_URL": "https://app.example.com"}), wantEnabled: true},
		{name: "a path is refused", env: with(map[string]string{"PUBLIC_API_URL": "https://api.example.com/v1"}), wantErr: true},
		{name: "a bare host is refused", env: with(map[string]string{"PUBLIC_WEB_URL": "app.example.com"}), wantErr: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			setEnv(t, tc.env)
			cfg, err := Load()
			if (err != nil) != tc.wantErr {
				t.Fatalf("Load() error = %v, want error %v", err, tc.wantErr)
			}
			if err == nil && cfg.MCPEnabled() != tc.wantEnabled {
				t.Fatalf("MCPEnabled() = %v, want %v", cfg.MCPEnabled(), tc.wantEnabled)
			}
		})
	}
}

func TestOAuthAndMCPLimits(t *testing.T) {
	setEnv(t, with(map[string]string{"AUTH_OAUTH_IP_MAX_REQUESTS": "7", "MCP_ACCOUNT_MAX_REQUESTS": "9"}))
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Auth.OAuthIPMaxRequests != 7 || cfg.Auth.MCPAccountMaxRequests != 9 {
		t.Fatalf("limits = %d, %d", cfg.Auth.OAuthIPMaxRequests, cfg.Auth.MCPAccountMaxRequests)
	}
}

func TestAssistant(t *testing.T) {
	tests := []struct {
		name    string
		env     map[string]string
		wantErr bool
		check   func(AssistantConfig) bool
	}{
		{name: "unset is off with the defaults", env: validEnv(), check: func(a AssistantConfig) bool {
			return a.Provider == "" && a.DailyMessages == 20 && a.MaxToolSteps == 4
		}},
		{name: "anthropic needs a key", env: with(map[string]string{"ASSISTANT_PROVIDER": "anthropic"}), wantErr: true},
		{name: "anthropic with a key", env: with(map[string]string{"ASSISTANT_PROVIDER": "anthropic", "ASSISTANT_API_KEY": secret}), check: func(a AssistantConfig) bool {
			return a.APIKey == secret
		}},
		{name: "anthropic defaults to Claude Sonnet", env: with(map[string]string{"ASSISTANT_PROVIDER": "anthropic", "ASSISTANT_API_KEY": secret}), check: func(a AssistantConfig) bool {
			return a.Model == "claude-sonnet-5-5" && a.InputUSDPerMTok > 0
		}},
		{name: "a free OpenAI-compatible provider defaults to Groq at no cost", env: with(map[string]string{"ASSISTANT_PROVIDER": "openai_compatible", "ASSISTANT_API_KEY": secret, "ASSISTANT_MODEL": "some-model"}), check: func(a AssistantConfig) bool {
			return a.BaseURL == "https://api.groq.com/openai/v1" && a.Model == "some-model" && a.InputUSDPerMTok == 0 && a.OutputUSDPerMTok == 0
		}},
		{name: "an OpenAI-compatible provider takes another endpoint and prices", env: with(map[string]string{"ASSISTANT_PROVIDER": "openai_compatible", "ASSISTANT_API_KEY": secret, "ASSISTANT_MODEL": "m", "ASSISTANT_BASE_URL": "https://openrouter.ai/api/v1", "ASSISTANT_INPUT_USD_PER_MTOK": "0.5", "ASSISTANT_OUTPUT_USD_PER_MTOK": "1"}), check: func(a AssistantConfig) bool {
			return a.BaseURL == "https://openrouter.ai/api/v1" && a.InputUSDPerMTok == 0.5
		}},
		{name: "an OpenAI-compatible provider needs a model", env: with(map[string]string{"ASSISTANT_PROVIDER": "openai_compatible", "ASSISTANT_API_KEY": secret}), wantErr: true},
		{name: "an unknown provider is refused", env: with(map[string]string{"ASSISTANT_PROVIDER": "other"}), wantErr: true},
		{name: "limits can be changed", env: with(map[string]string{"ASSISTANT_PROVIDER": "fake", "ASSISTANT_DAILY_MESSAGES": "5", "ASSISTANT_DAILY_COST_CAP_USD": "2.5", "ASSISTANT_MAX_TOOL_STEPS": "2", "ASSISTANT_REQUEST_TIMEOUT_SECONDS": "12"}), check: func(a AssistantConfig) bool {
			return a.DailyMessages == 5 && a.DailyCostCapUSD == 2.5 && a.MaxToolSteps == 2 && a.RequestTimeout.Seconds() == 12
		}},
		{name: "a bad limit is refused", env: with(map[string]string{"ASSISTANT_DAILY_COST_CAP_USD": "-1"}), wantErr: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			setEnv(t, tc.env)
			cfg, err := Load()
			if (err != nil) != tc.wantErr {
				t.Fatalf("Load() error = %v", err)
			}
			if err != nil && strings.Contains(err.Error(), secret) {
				t.Fatal("an error message contains the key")
			}
			if err == nil && !tc.check(cfg.Assistant) {
				t.Fatalf("assistant config = %+v", cfg.Assistant)
			}
		})
	}
}
