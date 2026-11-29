//go:build integration

package sync_test

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	medsync "github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/sync"
)

func contact(contactID string, base int, name, extra string) string {
	return fmt.Sprintf(`{"entity":"emergency_contact","base_version":%d,"row":{"id":"%s","name":"%s","phone_e164":"+201001234599","created_at":"2026-11-29T08:00:00Z"%s}}`, base, contactID, name, extra)
}

func TestEmergencyContactsSyncWithConflictsAndTombstones(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	s := e.SignIn(t, "+201001234567")
	contactID := id()

	expect(t, e.push(s.AccessToken, contact(contactID, 0, "أحمد", ""))[0], medsync.StatusApplied, 1)
	p := e.pull(s.AccessToken, 0)
	if len(p.Changes) != 1 || p.Changes[0].Entity != "emergency_contact" || p.Changes[0].Row["name"] != "أحمد" || p.Changes[0].Row["phone_e164"] != "+201001234599" {
		t.Fatalf("pull = %+v", p)
	}

	expect(t, e.push(s.AccessToken, contact(contactID, 1, "Ahmed", ""))[0], medsync.StatusApplied, 2)
	stale := e.push(s.AccessToken, contact(contactID, 1, "other device", ""))[0]
	expect(t, stale, medsync.StatusConflict, 2)
	if stale.Row["name"] != "Ahmed" {
		t.Errorf("conflict returned %v, want the stored copy", stale.Row["name"])
	}

	expect(t, e.push(s.AccessToken, contact(contactID, 2, "Ahmed", `,"deleted_at":"2026-11-29T09:00:00Z"`))[0], medsync.StatusApplied, 3)
	tail := e.pull(s.AccessToken, p.NextCursor).Changes
	if len(tail) != 1 || tail[0].Row["deleted_at"] != "2026-11-29T09:00:00Z" {
		t.Errorf("tombstone pull = %+v", tail)
	}
}

func TestEmergencyContactsAreIsolatedAndDeletedWithTheAccount(t *testing.T) {
	e := newEnv(t, config.DefaultSyncLimits())
	a := e.SignIn(t, "+201001234567")
	e.Clock.Advance(e.Limits.ResendCooldown)
	b := e.SignIn(t, "+201001234568")
	contactID := id()
	e.push(a.AccessToken, contact(contactID, 0, "أحمد", ""))
	e.push(b.AccessToken, contact(id(), 0, "أحمد", ""))

	if p := e.pull(b.AccessToken, 0); len(p.Changes) != 1 || p.Changes[0].Row["id"] == contactID {
		t.Fatalf("patient b pulled = %+v", p.Changes)
	}
	for i, r := range e.push(b.AccessToken, contact(contactID, 1, "changed", ""), contact(contactID, 1, "أحمد", `,"deleted_at":"2026-11-29T09:00:00Z"`)) {
		if r.Status != medsync.StatusRejected || r.Code != medsync.RejectNotFound || r.Row != nil {
			t.Errorf("change %d from patient b = %+v", i, r)
		}
	}
	if p := e.pull(a.AccessToken, 0); len(p.Changes) != 1 || p.Changes[0].Row["name"] != "أحمد" || p.Changes[0].Row["deleted_at"] != nil {
		t.Errorf("patient a's contact changed: %+v", p.Changes)
	}

	if res := e.Do(t, http.MethodDelete, "/v1/me", a.AccessToken, ""); res.Code != http.StatusNoContent {
		t.Fatalf("delete = %d %s", res.Code, res.Body)
	}
	var gone, kept int
	err := e.Pool.QueryRow(t.Context(), "SELECT count(*) FILTER (WHERE patient_id = $1), count(*) FILTER (WHERE patient_id = $2) FROM emergency_contacts", a.PatientID, b.PatientID).Scan(&gone, &kept)
	if err != nil || gone != 0 || kept != 1 {
		t.Errorf("deleted patient %d contacts, other patient %d, %v", gone, kept, err)
	}
}
