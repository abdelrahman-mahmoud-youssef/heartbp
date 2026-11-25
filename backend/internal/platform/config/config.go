package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Config struct {
	Port     string
	Database *pgxpool.Config
}

// Error messages name the variable only: values can hold credentials.
func Load() (Config, error) {
	var cfg Config
	var errs []error

	port, err := required("PORT")
	if err != nil {
		errs = append(errs, err)
	} else if n, err := strconv.Atoi(port); err != nil || n < 1 || n > 65535 {
		errs = append(errs, errors.New("PORT must be a port number from 1 to 65535"))
	} else {
		cfg.Port = port
	}

	dsn, err := required("DATABASE_URL")
	if err != nil {
		errs = append(errs, err)
	} else if cfg.Database, err = pgxpool.ParseConfig(dsn); err != nil {
		errs = append(errs, errors.New("DATABASE_URL is not a valid Postgres connection string"))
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
