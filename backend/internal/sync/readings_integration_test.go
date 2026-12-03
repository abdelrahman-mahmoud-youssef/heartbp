//go:build integration

package sync_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth/authtest"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	medsync "github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/sync"
)

func reading(readingID string, base int, extra string) string {
	return fmt.Sprintf(`{"entity":"bp_reading","base_version":%d,"row":{"id":"%s","systolic_mmhg":142,"diastolic_mmhg":91,"pulse_bpm":72,"measured_at":"2026-11-28T06:30:00Z","time_zone":"Africa/Cairo","source":"manual","created_at":"2026-11-28T06:31:00Z"%s}}`, base, readingID, extra)
}

func target(targetID string, base int, extra string) string {
	return fmt.Sprintf(`{"entity":"bp_target","base_version":%d,"row":{"id":"%s","systolic_upper_mmhg":130,"diastolic_upper_mmhg":80,"set_by":"patient","effective_from":"2026-11-28T06:00:00Z","created_at":"2026-11-28T06:00:00Z"%s}}`, base, targetID, extra)
}

func audit(auditID, kind, refID string) string {
	return fmt.Sprintf(`{"entity":"audit_event","base_version":0,"row":{"id":"%s","kind":"%s","ref_id":"%s","actor":"patient","occurred_at":"2026-11-28T06:31:00Z","created_at":"2026-11-28T06:31:00Z"}}`, auditID, kind, refID)
}

func TestReadingsTargetsAndAuditRoundTrip(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	s := e.NewPatient(t)
	readingID, targetID, auditID := id(), id(), id()

	for _, r := range e.push(s.AccessToken, reading(readingID, 0, `,"arm":"left","position":"sitting","note":"بعد الراحة"`), target(targetID, 0, ""), audit(auditID, "alert_raised", readingID)) {
		expect(t, r, medsync.StatusApplied, 1)
	}

	p := e.pull(s.AccessToken, 0)
	if len(p.Changes) != 3 {
		t.Fatalf("pull = %+v", p)
	}
	for i, entity := range []string{"bp_reading", "bp_target", "audit_event"} {
		if p.Changes[i].Entity != entity {
			t.Errorf("change %d is %s, want %s", i, p.Changes[i].Entity, entity)
		}
	}
	r := p.Changes[0].Row
	if r["systolic_mmhg"] != float64(142) || r["pulse_bpm"] != float64(72) || r["time_zone"] != "Africa/Cairo" || r["note"] != "بعد الراحة" || r["measured_at"] != "2026-11-28T06:30:00Z" {
		t.Errorf("reading = %+v", r)
	}
	if p.Changes[1].Row["set_by"] != "patient" || p.Changes[1].Row["systolic_lower_mmhg"] != nil {
		t.Errorf("target = %+v", p.Changes[1].Row)
	}
	if a := p.Changes[2].Row; a["kind"] != "alert_raised" || a["ref_id"] != readingID || a["version"] != float64(1) {
		t.Errorf("audit event = %+v", a)
	}
}

func TestReadingAndTargetConflictsAndTombstones(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	s := e.NewPatient(t)
	readingID, targetID := id(), id()
	e.push(s.AccessToken, reading(readingID, 0, ""), target(targetID, 0, ""))
	cursor := e.pull(s.AccessToken, 0).NextCursor

	expect(t, e.push(s.AccessToken, reading(readingID, 1, `,"note":"first edit"`))[0], medsync.StatusApplied, 2)
	stale := e.push(s.AccessToken, reading(readingID, 1, `,"note":"other device"`))[0]
	expect(t, stale, medsync.StatusConflict, 2)
	if stale.Row["note"] != "first edit" {
		t.Errorf("conflict returned %v, want the stored copy", stale.Row["note"])
	}

	expect(t, e.push(s.AccessToken, target(targetID, 1, `,"systolic_lower_mmhg":100`))[0], medsync.StatusApplied, 2)
	expect(t, e.push(s.AccessToken, target(targetID, 1, ""))[0], medsync.StatusConflict, 2)

	expect(t, e.push(s.AccessToken, reading(readingID, 2, `,"deleted_at":"2026-11-28T09:00:00Z"`))[0], medsync.StatusApplied, 3)
	expect(t, e.push(s.AccessToken, target(targetID, 2, `,"deleted_at":"2026-11-28T09:00:00Z"`))[0], medsync.StatusApplied, 3)
	p := e.pull(s.AccessToken, cursor)
	tombstones := 0
	for _, c := range p.Changes {
		if c.Row["deleted_at"] == "2026-11-28T09:00:00Z" {
			tombstones++
		}
	}
	if tombstones != 2 {
		t.Errorf("tombstones in pull = %d: %+v", tombstones, p.Changes)
	}
}

func TestAuditEventsAreAppendOnly(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	s := e.NewPatient(t)
	auditID, refID := id(), id()
	expect(t, e.push(s.AccessToken, audit(auditID, "emergency_started", refID))[0], medsync.StatusApplied, 1)

	retried := e.push(s.AccessToken, audit(auditID, "call_launched", id()))[0]
	expect(t, retried, medsync.StatusApplied, 1)
	if retried.Row["kind"] != "emergency_started" || retried.Row["ref_id"] != refID {
		t.Errorf("a repeated push changed an audit row: %+v", retried.Row)
	}
	var rows int
	if err := e.Pool.QueryRow(t.Context(), "SELECT count(*) FROM audit_events WHERE id = $1 AND kind = 'emergency_started'", auditID).Scan(&rows); err != nil || rows != 1 {
		t.Errorf("stored audit rows = %d, %v", rows, err)
	}
}

func TestDoctorSetTargetsCannotBeChangedByThePatient(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	s := e.NewPatient(t)
	targetID := id()
	_, err := e.Pool.Exec(t.Context(), `INSERT INTO bp_targets (id, patient_id, systolic_upper_mmhg, diastolic_upper_mmhg, set_by, effective_from, created_at, updated_at, version, change_seq)
		VALUES ($1, $2, 135, 85, 'doctor', now(), now(), now(), 1, nextval('sync_change_seq'))`, targetID, s.PatientID)
	if err != nil {
		t.Fatal(err)
	}

	for i, change := range []string{
		target(targetID, 1, ""),
		target(targetID, 1, `,"deleted_at":"2026-11-28T09:00:00Z"`),
	} {
		r := e.push(s.AccessToken, change)[0]
		if r.Status != medsync.StatusRejected || r.Code != medsync.RejectDoctorSet {
			t.Errorf("change %d to a doctor-set target = %+v", i, r)
		}
	}
	forged := strings.Replace(target(id(), 0, ""), `"set_by":"patient"`, `"set_by":"doctor"`, 1)
	res := e.Do(t, http.MethodPost, "/v1/sync/push", s.AccessToken, `{"changes":[`+forged+`]}`)
	if res.Code != http.StatusUnprocessableEntity {
		t.Errorf("a patient pushing a doctor-set target = %d %s", res.Code, res.Body)
	}

	var upper, version int
	if err := e.Pool.QueryRow(t.Context(), "SELECT systolic_upper_mmhg, version FROM bp_targets WHERE id = $1 AND deleted_at IS NULL", targetID).Scan(&upper, &version); err != nil || upper != 135 || version != 1 {
		t.Errorf("doctor-set target = %d version %d, %v", upper, version, err)
	}
}

func TestReadingsAreIsolatedBetweenPatients(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	a := e.NewPatient(t)
	b := e.NewPatient(t)
	readingID, targetID, auditID := id(), id(), id()
	e.push(a.AccessToken, reading(readingID, 0, ""), target(targetID, 0, ""), audit(auditID, "alert_raised", readingID))

	if p := e.pull(b.AccessToken, 0); len(p.Changes) != 0 {
		t.Fatalf("patient b pulled %d of patient a's rows", len(p.Changes))
	}
	for i, r := range e.push(b.AccessToken,
		reading(readingID, 1, `,"note":"changed"`),
		reading(readingID, 1, `,"deleted_at":"2026-11-28T09:00:00Z"`),
		target(targetID, 1, `,"systolic_lower_mmhg":90`),
		audit(auditID, "call_launched", readingID),
	) {
		if r.Status != medsync.StatusRejected || r.Code != medsync.RejectNotFound || r.Row != nil {
			t.Errorf("change %d from patient b = %+v", i, r)
		}
	}

	p := e.pull(a.AccessToken, 0)
	if len(p.Changes) != 3 || p.Changes[0].Row["note"] != nil || p.Changes[0].Row["deleted_at"] != nil || p.Changes[1].Row["systolic_lower_mmhg"] != nil || p.Changes[2].Row["kind"] != "alert_raised" {
		t.Errorf("patient a's rows changed: %+v", p.Changes)
	}
}

func TestDeleteAccountRemovesReadingsTargetsAndAudit(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	a := e.NewPatient(t)
	b := e.NewPatient(t)
	for _, s := range []authtest.Session{a, b} {
		readingID := id()
		e.push(s.AccessToken, reading(readingID, 0, ""), target(id(), 0, ""), audit(id(), "alert_raised", readingID))
	}

	if res := e.Do(t, http.MethodDelete, "/v1/me", a.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("delete = %d %s", res.Code, res.Body)
	}
	for _, table := range []string{"bp_readings", "bp_targets", "audit_events"} {
		var gone, kept int
		err := e.Pool.QueryRow(t.Context(), "SELECT count(*) FILTER (WHERE patient_id = $1), count(*) FILTER (WHERE patient_id = $2) FROM "+table, a.PatientID, b.PatientID).Scan(&gone, &kept)
		if err != nil || gone != 0 || kept != 1 {
			t.Errorf("%s: deleted patient %d rows, other patient %d rows, %v", table, gone, kept, err)
		}
	}
}

func TestANewlyLinkedDeviceSeesTheAccountsData(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	phone := e.NewPatient(t)
	readingID := id()
	expect(t, e.push(phone.AccessToken, reading(readingID, 0, ""))[0], medsync.StatusApplied, 1)

	web := e.LinkDevice(t, phone.AccessToken)

	p := e.pull(web.AccessToken, 0)
	if len(p.Changes) != 1 || p.Changes[0].Row["id"] != readingID {
		t.Fatalf("the linked device pulled %+v", p)
	}
	webReading := id()
	expect(t, e.push(web.AccessToken, reading(webReading, 0, ""))[0], medsync.StatusApplied, 1)
	if p := e.pull(phone.AccessToken, p.NextCursor); len(p.Changes) != 1 || p.Changes[0].Row["id"] != webReading {
		t.Fatalf("the phone pulled %+v", p)
	}
}
