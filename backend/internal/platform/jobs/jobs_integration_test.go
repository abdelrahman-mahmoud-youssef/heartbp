//go:build integration

package jobs_test

import (
	"log/slog"
	"testing"

	"github.com/riverqueue/river/rivertype"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbtest"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/jobs"
)

type probeArgs struct{}

func (probeArgs) Kind() string { return "probe" }

func TestClientAgainstMigratedSchema(t *testing.T) {
	pool := dbtest.NewPool(t)
	ctx := t.Context()

	client, err := jobs.New(pool, slog.New(slog.DiscardHandler))
	if err != nil {
		t.Fatalf("jobs.New: %v", err)
	}

	inserted, err := client.Insert(ctx, probeArgs{}, nil)
	if err != nil {
		t.Fatalf("Insert: %v", err)
	}
	job, err := client.JobGet(ctx, inserted.Job.ID)
	if err != nil {
		t.Fatalf("JobGet: %v", err)
	}
	if job.Kind != "probe" || job.State != rivertype.JobStateAvailable {
		t.Errorf("job kind %q state %q, want probe available", job.Kind, job.State)
	}

	if err := client.Stop(ctx); err != nil {
		t.Errorf("Stop: %v", err)
	}
}
