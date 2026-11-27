//go:build integration

package jobs_test

import (
	"context"
	"log/slog"
	"testing"
	"time"

	"github.com/riverqueue/river"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbtest"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/jobs"
)

type probeArgs struct{}

func (probeArgs) Kind() string { return "probe" }

type probeWorker struct {
	river.WorkerDefaults[probeArgs]
	done chan struct{}
}

func (w *probeWorker) Work(context.Context, *river.Job[probeArgs]) error {
	close(w.done)
	return nil
}

func TestClientRunsRegisteredWorkers(t *testing.T) {
	pool := dbtest.NewPool(t)
	ctx := t.Context()
	worker := &probeWorker{done: make(chan struct{})}
	workers := river.NewWorkers()
	river.AddWorker(workers, worker)

	client, err := jobs.New(pool, slog.New(slog.DiscardHandler), workers, nil)
	if err != nil {
		t.Fatalf("jobs.New: %v", err)
	}
	if err := client.Start(ctx); err != nil {
		t.Fatalf("Start: %v", err)
	}
	if _, err := client.Insert(ctx, probeArgs{}, nil); err != nil {
		t.Fatalf("Insert: %v", err)
	}

	select {
	case <-worker.done:
	case <-time.After(15 * time.Second):
		t.Fatal("the job did not run")
	}
	if err := client.Stop(ctx); err != nil {
		t.Errorf("Stop: %v", err)
	}
}
