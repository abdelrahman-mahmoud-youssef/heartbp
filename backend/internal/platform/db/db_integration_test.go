//go:build integration

package db_test

import (
	"slices"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbtest"
)

func TestConcurrentMigrate(t *testing.T) {
	pool := dbtest.NewEmptyPool(t)

	var wg sync.WaitGroup
	errs := make([]error, 3)
	for i := range errs {
		wg.Go(func() { errs[i] = db.Migrate(t.Context(), pool) })
	}
	wg.Wait()
	for i, err := range errs {
		if err != nil {
			t.Errorf("Migrate %d: %v", i, err)
		}
	}

	rows, err := pool.Query(t.Context(),
		`SELECT table_name FROM information_schema.tables
		 WHERE table_schema = 'public' AND table_name LIKE 'river\_%' ORDER BY table_name`)
	if err != nil {
		t.Fatalf("list river tables: %v", err)
	}
	tables, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatalf("scan river tables: %v", err)
	}
	want := []string{"river_job", "river_leader", "river_notification", "river_queue"}
	if !slices.Equal(tables, want) {
		t.Errorf("river tables = %v, want %v", tables, want)
	}
}
