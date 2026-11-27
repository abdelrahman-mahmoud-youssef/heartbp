package sync

import (
	"encoding/json/v2"
	"errors"
	"strings"
	"testing"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/httpx"
)

func TestApplies(t *testing.T) {
	if !applies(3, 3) {
		t.Error("a change from the stored version was refused")
	}
	if applies(4, 3) || applies(3, 4) || applies(1, 0) {
		t.Error("a change from another version applied")
	}
}

func TestDoseRules(t *testing.T) {
	statuses := []string{statusPending, statusTaken, statusSkipped, statusMissed}
	for _, stored := range statuses {
		for _, incoming := range statuses {
			want := (incoming == statusTaken || incoming == statusSkipped) && (stored == statusPending || stored == statusMissed)
			if got := doseFactWins(stored, incoming); got != want {
				t.Errorf("doseFactWins(%s, %s) = %v", stored, incoming, got)
			}
			if !doseApplies(2, 2, stored, incoming) {
				t.Errorf("a %s → %s change from the stored version was refused", stored, incoming)
			}
			if got := doseApplies(3, 2, stored, incoming); got != want {
				t.Errorf("stale %s → %s applied = %v, want %v", stored, incoming, got, want)
			}
		}
	}
}

func TestPageMergesTablesInCursorOrder(t *testing.T) {
	changes := []PullChange{
		{Entity: EntityMedication, seq: 4}, {Entity: EntityMedication, seq: 9},
		{Entity: EntitySchedule, seq: 5}, {Entity: EntitySchedule, seq: 7},
		{Entity: EntityDoseEvent, seq: 6},
	}

	p := page(changes, 3, 3)
	var seqs []int64
	for _, c := range p.Changes {
		seqs = append(seqs, c.seq)
	}
	if len(seqs) != 3 || seqs[0] != 4 || seqs[1] != 5 || seqs[2] != 6 || !p.HasMore || p.NextCursor != 6 {
		t.Errorf("page = %v more %v next %d", seqs, p.HasMore, p.NextCursor)
	}

	empty := page(nil, 12, 3)
	if empty.Changes == nil || len(empty.Changes) != 0 || empty.HasMore || empty.NextCursor != 12 {
		t.Errorf("empty page = %+v", empty)
	}
}

const (
	medID   = "0193a1b2-0000-7000-8000-000000000001"
	schedID = "0193a1b2-0000-7000-8000-000000000002"
	doseID  = "0193a1b2-0000-7000-8000-000000000003"
)

func validate(t *testing.T, body string) map[string]string {
	t.Helper()
	var req pushRequest
	if err := json.Unmarshal([]byte(body), &req, json.RejectUnknownMembers(true)); err != nil {
		t.Fatalf("decode: %v", err)
	}
	err := req.Validate()
	if err == nil {
		return nil
	}
	var apiErr *httpx.Error
	if !errors.As(err, &apiErr) {
		t.Fatalf("error %v is not an API error", err)
	}
	return apiErr.Fields
}

func TestPushValidation(t *testing.T) {
	med := func(fields string) string {
		return `{"changes":[{"entity":"medication","base_version":0,"row":{"id":"` + medID + `","created_at":"2026-11-27T08:00:00Z"` + fields + `}}]}`
	}
	valid := `,"name":"أملوديبين","dose_text":"٥ مجم مرة يومياً","start_date":"2026-11-27","active":true`

	if f := validate(t, med(valid)); f != nil {
		t.Fatalf("valid medication: %v", f)
	}
	tests := []struct {
		name, body, field, code string
	}{
		{"blank name", med(`,"name":"  ","dose_text":"x","start_date":"2026-11-27"`), "changes[0].row.name", "required"},
		{"long name", med(`,"name":"` + strings.Repeat("ا", nameMax+1) + `","dose_text":"x","start_date":"2026-11-27"`), "changes[0].row.name", "too_long"},
		{"long dose text", med(`,"name":"x","dose_text":"` + strings.Repeat("x", doseTextMax+1) + `","start_date":"2026-11-27"`), "changes[0].row.dose_text", "too_long"},
		{"long instructions", med(valid + `,"instructions":"` + strings.Repeat("x", instructionsMax+1) + `"`), "changes[0].row.instructions", "too_long"},
		{"bad date", med(`,"name":"x","dose_text":"x","start_date":"27/11/2026"`), "changes[0].row.start_date", "invalid"},
		{"end before start", med(valid + `,"end_date":"2026-11-26"`), "changes[0].row.end_date", "before_start"},
		{"unknown member in row", med(valid + `,"patient_id":"` + medID + `"`), "changes[0].row", "invalid"},
		{"unknown entity", `{"changes":[{"entity":"reading","base_version":0,"row":{}}]}`, "changes[0].entity", "invalid"},
		{"negative base", `{"changes":[{"entity":"medication","base_version":-1,"row":{}}]}`, "changes[0].base_version", "invalid"},
		{"bad time of day", `{"changes":[{"entity":"medication_schedule","base_version":0,"row":{"id":"` + schedID + `","medication_id":"` + medID + `","time_of_day":"24:00","weekdays":127,"created_at":"2026-11-27T08:00:00Z"}}]}`, "changes[0].row.time_of_day", "invalid"},
		{"no weekdays", `{"changes":[{"entity":"medication_schedule","base_version":0,"row":{"id":"` + schedID + `","medication_id":"` + medID + `","time_of_day":"08:00","weekdays":0,"created_at":"2026-11-27T08:00:00Z"}}]}`, "changes[0].row.weekdays", "invalid"},
		{"bad status", `{"changes":[{"entity":"dose_event","base_version":0,"row":{"id":"` + doseID + `","medication_id":"` + medID + `","schedule_id":"` + schedID + `","scheduled_local":"2026-11-27T08:00","scheduled_at":"2026-11-27T06:00:00Z","status":"done","created_at":"2026-11-27T08:00:00Z"}}]}`, "changes[0].row.status", "invalid"},
		{"one-digit hour", `{"changes":[{"entity":"dose_event","base_version":0,"row":{"id":"` + doseID + `","medication_id":"` + medID + `","schedule_id":"` + schedID + `","scheduled_local":"2026-11-27T9:05","scheduled_at":"2026-11-27T06:00:00Z","status":"taken","created_at":"2026-11-27T08:00:00Z"}}]}`, "changes[0].row.scheduled_local", "invalid"},
		{"one-digit day", med(`,"name":"x","dose_text":"x","start_date":"2026-11-7"`), "changes[0].row.start_date", "invalid"},
		{"bad local time", `{"changes":[{"entity":"dose_event","base_version":0,"row":{"id":"` + doseID + `","medication_id":"` + medID + `","schedule_id":"` + schedID + `","scheduled_local":"2026-11-27 08:00","scheduled_at":"2026-11-27T06:00:00Z","status":"taken","created_at":"2026-11-27T08:00:00Z"}}]}`, "changes[0].row.scheduled_local", "invalid"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if f := validate(t, tc.body); f[tc.field] != tc.code {
				t.Errorf("fields = %v, want %s: %s", f, tc.field, tc.code)
			}
		})
	}
}

func TestDoseTextIsKeptExactly(t *testing.T) {
	text := "  ½ قرص  بعد الأكل\n"
	var req pushRequest
	body := `{"changes":[{"entity":"medication","base_version":0,"row":{"id":"` + medID + `","name":"x","dose_text":` + quote(text) + `,"start_date":"2026-11-27","created_at":"2026-11-27T08:00:00Z"}}]}`
	if err := json.Unmarshal([]byte(body), &req); err != nil {
		t.Fatal(err)
	}
	if err := req.Validate(); err != nil {
		t.Fatal(err)
	}
	if req.Changes[0].medication.DoseText != text {
		t.Errorf("dose text = %q", req.Changes[0].medication.DoseText)
	}
}

func quote(s string) string {
	b, _ := json.Marshal(s)
	return string(b)
}
