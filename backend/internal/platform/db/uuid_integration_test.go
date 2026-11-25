//go:build integration

package db_test

import (
	"slices"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbtest"
)

func TestStdlibUUIDRoundTrip(t *testing.T) {
	pool := dbtest.NewEmptyPool(t)
	ctx := t.Context()

	if _, err := pool.Exec(ctx, `CREATE TABLE uuid_probe (id uuid PRIMARY KEY, ref uuid)`); err != nil {
		t.Fatalf("create table: %v", err)
	}
	id, ref := uuid.NewV7(), uuid.NewV7()

	for _, mode := range []pgx.QueryExecMode{pgx.QueryExecModeCacheStatement, pgx.QueryExecModeSimpleProtocol} {
		if _, err := pool.Exec(ctx, `TRUNCATE uuid_probe`); err != nil {
			t.Fatalf("truncate: %v", err)
		}
		if _, err := pool.Exec(ctx, `INSERT INTO uuid_probe (id, ref) VALUES ($1, $2), ($3, NULL)`, mode, id, &ref, ref); err != nil {
			t.Fatalf("mode %v: insert: %v", mode, err)
		}

		var gotID uuid.UUID
		var gotRef *uuid.UUID
		var asText string
		err := pool.QueryRow(ctx, `SELECT id, ref, id::text FROM uuid_probe WHERE id = $1`, mode, id).Scan(&gotID, &gotRef, &asText)
		if err != nil {
			t.Fatalf("mode %v: select: %v", mode, err)
		}
		if gotID != id || gotRef == nil || *gotRef != ref || asText != id.String() {
			t.Errorf("mode %v: got id %v ref %v text %q, want %v %v %q", mode, gotID, gotRef, asText, id, ref, id.String())
		}

		var nullRef *uuid.UUID
		if err := pool.QueryRow(ctx, `SELECT ref FROM uuid_probe WHERE id = $1`, mode, ref).Scan(&nullRef); err != nil {
			t.Fatalf("mode %v: select null: %v", mode, err)
		}
		if nullRef != nil {
			t.Errorf("mode %v: NULL scanned as %v, want nil", mode, nullRef)
		}

		// The simple protocol sends no parameter types, so []uuid.UUID needs a registered _uuid type there.
		if mode == pgx.QueryExecModeSimpleProtocol {
			continue
		}
		var ids []uuid.UUID
		if err := pool.QueryRow(ctx, `SELECT array_agg(id ORDER BY id) FROM uuid_probe WHERE id = ANY($1)`, mode, []uuid.UUID{id, ref}).Scan(&ids); err != nil {
			t.Fatalf("mode %v: array: %v", mode, err)
		}
		want := []uuid.UUID{id, ref}
		slices.SortFunc(want, uuid.UUID.Compare)
		if !slices.Equal(ids, want) {
			t.Errorf("mode %v: array = %v, want %v", mode, ids, want)
		}
	}
}
