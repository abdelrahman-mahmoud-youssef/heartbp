package config

import (
	"os"
	"strings"
	"testing"
)

const secret = "s3cr3t-value"

func TestLoad(t *testing.T) {
	tests := []struct {
		name        string
		port        string
		databaseURL string
		unset       bool
		wantErrs    []string
	}{
		{
			name:        "valid",
			port:        "8080",
			databaseURL: "postgres://heartbp:" + secret + "@localhost:5432/heartbp",
		},
		{
			name:     "both unset",
			unset:    true,
			wantErrs: []string{"missing required environment variable PORT", "missing required environment variable DATABASE_URL"},
		},
		{
			name:     "both empty",
			wantErrs: []string{"missing required environment variable PORT", "missing required environment variable DATABASE_URL"},
		},
		{
			name:        "port not a number",
			port:        secret,
			databaseURL: "postgres://localhost/heartbp",
			wantErrs:    []string{"PORT must be a port number from 1 to 65535"},
		},
		{
			name:        "port out of range",
			port:        "70000",
			databaseURL: "postgres://localhost/heartbp",
			wantErrs:    []string{"PORT must be a port number from 1 to 65535"},
		},
		{
			name:        "invalid database url",
			port:        "8080",
			databaseURL: "postgres://heartbp:" + secret + "@localhost:notaport/heartbp",
			wantErrs:    []string{"DATABASE_URL is not a valid Postgres connection string"},
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("PORT", tc.port)
			t.Setenv("DATABASE_URL", tc.databaseURL)
			if tc.unset {
				_ = os.Unsetenv("PORT")
				_ = os.Unsetenv("DATABASE_URL")
			}

			cfg, err := Load()

			if len(tc.wantErrs) == 0 {
				if err != nil {
					t.Fatalf("Load() error = %v", err)
				}
				if cfg.Port != tc.port || cfg.Database == nil {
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
