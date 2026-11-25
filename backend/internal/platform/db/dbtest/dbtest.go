//go:build integration

package dbtest

import (
	"crypto/rand"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/modules/postgres"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db"
)

// Keep in step with the image in compose.yaml.
const image = "postgres:18.7-alpine"

func NewPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	pool := NewEmptyPool(t)
	if err := db.Migrate(t.Context(), pool); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	return pool
}

func NewEmptyPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	ctx := t.Context()

	ctr, err := postgres.Run(ctx, image,
		postgres.WithDatabase("heartbp"),
		postgres.WithUsername("heartbp"),
		postgres.WithPassword(rand.Text()),
		postgres.BasicWaitStrategies(),
	)
	testcontainers.CleanupContainer(t, ctr)
	if err != nil {
		t.Fatalf("start postgres: %v", err)
	}
	dsn, err := ctr.ConnectionString(ctx, "sslmode=disable")
	if err != nil {
		t.Fatalf("connection string: %v", err)
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatalf("parse connection string: %v", err)
	}
	pool, err := db.Open(ctx, cfg)
	if err != nil {
		t.Fatalf("open pool: %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}
