//go:build integration

package sync_test

import (
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth/authtest"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	medsync "github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/sync"
)

type result struct {
	Entity string         `json:"entity"`
	ID     string         `json:"id"`
	Status string         `json:"status"`
	Code   string         `json:"code"`
	Row    map[string]any `json:"row"`
}

type pullPage struct {
	Changes []struct {
		Entity string         `json:"entity"`
		Row    map[string]any `json:"row"`
	} `json:"changes"`
	NextCursor int64 `json:"next_cursor"`
	HasMore    bool  `json:"has_more"`
}

type env struct {
	*authtest.Harness
	t *testing.T
}

func newEnv(t *testing.T, limits config.SyncLimits) env {
	h := authtest.New(t)
	medsync.NewHandler(medsync.NewService(h.Pool, limits, h.Clock.Now), h.Auth, slog.New(slog.DiscardHandler)).Register(h.Mux)
	return env{h, t}
}

func (e env) push(token string, changes ...string) []result {
	e.t.Helper()
	res := e.Do(e.t, http.MethodPost, "/v1/sync/push", token, `{"changes":[`+strings.Join(changes, ",")+`]}`)
	if res.Code != http.StatusOK {
		e.t.Fatalf("push = %d %s", res.Code, res.Body)
	}
	var out struct {
		Results []result `json:"results"`
	}
	res.Decode(e.t, &out)
	if len(out.Results) != len(changes) {
		e.t.Fatalf("%d results for %d changes: %s", len(out.Results), len(changes), res.Body)
	}
	return out.Results
}

func (e env) pull(token string, since int64) pullPage {
	e.t.Helper()
	res := e.Do(e.t, http.MethodGet, fmt.Sprintf("/v1/sync/pull?since=%d", since), token, "")
	if res.Code != http.StatusOK {
		e.t.Fatalf("pull = %d %s", res.Code, res.Body)
	}
	var p pullPage
	res.Decode(e.t, &p)
	return p
}

func id() string { return uuid.NewV7().String() }

func medication(medID string, base int, extra string) string {
	return fmt.Sprintf(`{"entity":"medication","base_version":%d,"row":{"id":"%s","name":"Amlodipine","dose_text":"5 mg once daily","start_date":"2026-11-27","active":true,"created_at":"2026-11-27T08:00:00Z"%s}}`, base, medID, extra)
}

func schedule(schedID, medID string, base int) string {
	return fmt.Sprintf(`{"entity":"medication_schedule","base_version":%d,"row":{"id":"%s","medication_id":"%s","time_of_day":"08:00","weekdays":127,"created_at":"2026-11-27T08:00:00Z"}}`, base, schedID, medID)
}

func dose(doseID, medID, schedID string, base int, status string) string {
	return fmt.Sprintf(`{"entity":"dose_event","base_version":%d,"row":{"id":"%s","medication_id":"%s","schedule_id":"%s","scheduled_local":"2026-11-28T08:00","scheduled_at":"2026-11-28T06:00:00Z","status":"%s","acted_at":"2026-11-28T06:05:00Z","created_at":"2026-11-28T06:05:00Z"}}`, base, doseID, medID, schedID, status)
}

func expect(t *testing.T, r result, status string, version float64) {
	t.Helper()
	if r.Status != status || (version > 0 && r.Row["version"] != version) {
		t.Fatalf("%s %s = %s %s version %v, want %s version %v", r.Entity, r.ID, r.Status, r.Code, r.Row["version"], status, version)
	}
}

func TestPushThenPull(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	s := e.SignIn(t, "+201001234567")
	medID, schedID, doseID := id(), id(), id()

	results := e.push(s.AccessToken, medication(medID, 0, ""), schedule(schedID, medID, 0), dose(doseID, medID, schedID, 0, "taken"))
	for _, r := range results {
		expect(t, r, medsync.StatusApplied, 1)
	}

	p := e.pull(s.AccessToken, 0)
	if len(p.Changes) != 3 || p.HasMore {
		t.Fatalf("pull = %+v", p)
	}
	for i, entity := range []string{"medication", "medication_schedule", "dose_event"} {
		if p.Changes[i].Entity != entity {
			t.Errorf("change %d is %s, want %s", i, p.Changes[i].Entity, entity)
		}
	}
	if p.Changes[0].Row["dose_text"] != "5 mg once daily" || p.Changes[2].Row["status"] != "taken" {
		t.Errorf("rows = %+v", p.Changes)
	}
	if again := e.pull(s.AccessToken, p.NextCursor); len(again.Changes) != 0 || again.NextCursor != p.NextCursor {
		t.Errorf("pull from the cursor = %+v", again)
	}

	retried := e.push(s.AccessToken, medication(medID, 0, ""), schedule(schedID, medID, 0), dose(doseID, medID, schedID, 0, "taken"))
	for _, r := range retried {
		expect(t, r, medsync.StatusConflict, 1)
	}
	if after := e.pull(s.AccessToken, p.NextCursor); len(after.Changes) != 0 {
		t.Errorf("a retried push changed rows: %+v", after)
	}
}

func TestVersionConflictsAndTombstones(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	s := e.SignIn(t, "+201001234567")
	medID := id()
	e.push(s.AccessToken, medication(medID, 0, ""))
	cursor := e.pull(s.AccessToken, 0).NextCursor

	expect(t, e.push(s.AccessToken, medication(medID, 1, `,"instructions":"after food"`))[0], medsync.StatusApplied, 2)
	stale := e.push(s.AccessToken, medication(medID, 1, `,"instructions":"before food"`))[0]
	expect(t, stale, medsync.StatusConflict, 2)
	if stale.Row["instructions"] != "after food" {
		t.Errorf("conflict returned %v, want the stored copy", stale.Row["instructions"])
	}

	expect(t, e.push(s.AccessToken, medication(medID, 2, `,"deleted_at":"2026-11-27T09:00:00Z"`))[0], medsync.StatusApplied, 3)
	p := e.pull(s.AccessToken, cursor)
	if len(p.Changes) != 1 || p.Changes[0].Row["deleted_at"] != "2026-11-27T09:00:00Z" || p.Changes[0].Row["version"] != float64(3) {
		t.Errorf("tombstone pull = %+v", p)
	}
	expect(t, e.push(s.AccessToken, medication(medID, 2, ""))[0], medsync.StatusConflict, 3)
}

func TestDoseStatusRules(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	s := e.SignIn(t, "+201001234567")
	medID, schedID, doseID := id(), id(), id()
	e.push(s.AccessToken, medication(medID, 0, ""), schedule(schedID, medID, 0))

	expect(t, e.push(s.AccessToken, dose(doseID, medID, schedID, 0, "missed"))[0], medsync.StatusApplied, 1)
	taken := e.push(s.AccessToken, dose(doseID, medID, schedID, 0, "taken"))[0]
	expect(t, taken, medsync.StatusApplied, 2)

	expect(t, e.push(s.AccessToken, dose(doseID, medID, schedID, 0, "missed"))[0], medsync.StatusConflict, 2)
	expect(t, e.push(s.AccessToken, dose(doseID, medID, schedID, 1, "skipped"))[0], medsync.StatusConflict, 2)

	otherDevice := id()
	merged := e.push(s.AccessToken, dose(otherDevice, medID, schedID, 0, "skipped"))[0]
	expect(t, merged, medsync.StatusConflict, 2)
	if merged.ID != otherDevice || merged.Row["id"] != doseID || merged.Row["status"] != "taken" {
		t.Errorf("merge returned %+v, want the stored row under the stored ID", merged)
	}

	slotID, slotDevice := id(), id()
	missed := strings.Replace(dose(slotID, medID, schedID, 0, "missed"), "2026-11-28T08:00", "2026-11-29T08:00", 1)
	expect(t, e.push(s.AccessToken, missed)[0], medsync.StatusApplied, 1)
	late := strings.Replace(dose(slotDevice, medID, schedID, 0, "taken"), "2026-11-28T08:00", "2026-11-29T08:00", 1)
	adopted := e.push(s.AccessToken, late)[0]
	expect(t, adopted, medsync.StatusApplied, 2)
	if adopted.Row["id"] != slotID || adopted.Row["status"] != "taken" {
		t.Errorf("taken from another device = %+v, want it merged into the stored row", adopted.Row)
	}
}

func TestPatientsCannotSeeOrTouchEachOther(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	a := e.SignIn(t, "+201001234567")
	e.Clock.Advance(e.Limits.ResendCooldown)
	b := e.SignIn(t, "+201001234568")
	medID, schedID, doseID := id(), id(), id()
	e.push(a.AccessToken, medication(medID, 0, ""), schedule(schedID, medID, 0), dose(doseID, medID, schedID, 0, "taken"))

	if p := e.pull(b.AccessToken, 0); len(p.Changes) != 0 {
		t.Fatalf("patient b pulled %d of patient a's rows", len(p.Changes))
	}
	for i, r := range e.push(b.AccessToken,
		medication(medID, 1, `,"instructions":"changed"`),
		schedule(schedID, medID, 1),
		schedule(id(), medID, 0),
		dose(doseID, medID, schedID, 1, "skipped"),
		dose(id(), medID, schedID, 0, "skipped"),
	) {
		if r.Status != medsync.StatusRejected || r.Code != medsync.RejectNotFound || r.Row != nil {
			t.Errorf("change %d from patient b = %+v", i, r)
		}
	}

	p := e.pull(a.AccessToken, 0)
	if len(p.Changes) != 3 || p.Changes[0].Row["instructions"] != nil || p.Changes[0].Row["version"] != float64(1) || p.Changes[2].Row["status"] != "taken" {
		t.Errorf("patient a's rows changed: %+v", p.Changes)
	}
}

func TestPullPagesAndPushLimit(t *testing.T) {
	e := newEnv(t, config.SyncLimits{MaxPushChanges: 5, PullPageSize: 2})
	s := e.SignIn(t, "+201001234567")
	var changes []string
	for range 5 {
		changes = append(changes, medication(id(), 0, ""))
	}
	e.push(s.AccessToken, changes...)

	var sizes []int
	var cursor int64
	seen := map[any]bool{}
	for {
		p := e.pull(s.AccessToken, cursor)
		sizes = append(sizes, len(p.Changes))
		for _, c := range p.Changes {
			seen[c.Row["id"]] = true
		}
		cursor = p.NextCursor
		if !p.HasMore {
			break
		}
	}
	if fmt.Sprint(sizes) != "[2 2 1]" || len(seen) != 5 {
		t.Errorf("pages %v, %d distinct rows", sizes, len(seen))
	}

	res := e.Do(t, http.MethodPost, "/v1/sync/push", s.AccessToken, `{"changes":[`+strings.Join(append(changes, medication(id(), 0, "")), ",")+`]}`)
	if res.Code != http.StatusUnprocessableEntity || !strings.Contains(res.Body, `"changes":"too_many"`) {
		t.Errorf("oversized batch = %d %s", res.Code, res.Body)
	}
	for _, q := range []string{"-1", "abc"} {
		if res := e.Do(t, http.MethodGet, "/v1/sync/pull?since="+q, s.AccessToken, ""); res.Code != http.StatusUnprocessableEntity {
			t.Errorf("since=%s = %d", q, res.Code)
		}
	}
}

func TestSyncNeedsAToken(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	if res := e.Do(t, http.MethodGet, "/v1/sync/pull", "", ""); res.Code != http.StatusUnauthorized {
		t.Errorf("pull without a token = %d", res.Code)
	}
	if res := e.Do(t, http.MethodPost, "/v1/sync/push", "nope", `{"changes":[]}`); res.Code != http.StatusUnauthorized {
		t.Errorf("push with a bad token = %d", res.Code)
	}
}

func TestDeleteAccountRemovesSyncedData(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	a := e.SignIn(t, "+201001234567")
	e.Clock.Advance(e.Limits.ResendCooldown)
	b := e.SignIn(t, "+201001234568")
	for _, s := range []authtest.Session{a, b} {
		medID, schedID := id(), id()
		e.push(s.AccessToken, medication(medID, 0, ""), schedule(schedID, medID, 0), dose(id(), medID, schedID, 0, "taken"))
	}

	if res := e.Do(t, http.MethodDelete, "/v1/me", a.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("delete = %d %s", res.Code, res.Body)
	}
	for _, table := range []string{"medications", "medication_schedules", "dose_events"} {
		var gone, kept int
		err := e.Pool.QueryRow(t.Context(), "SELECT count(*) FILTER (WHERE patient_id = $1), count(*) FILTER (WHERE patient_id = $2) FROM "+table, a.PatientID, b.PatientID).Scan(&gone, &kept)
		if err != nil || gone != 0 || kept != 1 {
			t.Errorf("%s: deleted patient %d rows, other patient %d rows, %v", table, gone, kept, err)
		}
	}
	if p := e.pull(b.AccessToken, 0); len(p.Changes) != 3 {
		t.Errorf("the other patient's data changed: %d rows", len(p.Changes))
	}
}
