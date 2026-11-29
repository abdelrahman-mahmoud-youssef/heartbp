package sync

import (
	"strings"
	"testing"
)

const contactID = "0193a1b2-0000-7000-8000-000000000021"

func contactChange(fields string) string {
	return `{"changes":[{"entity":"emergency_contact","base_version":0,"row":{"id":"` + contactID + `","created_at":"2026-11-29T08:00:00Z"` + fields + `}}]}`
}

func TestEmergencyContactValidation(t *testing.T) {
	for _, body := range []string{
		contactChange(`,"name":"أحمد","phone_e164":"+201001234567"`),
		contactChange(`,"name":"Sara","phone_e164":"+12025550123","deleted_at":"2026-11-29T09:00:00Z"`),
	} {
		if f := validate(t, body); f != nil {
			t.Fatalf("valid contact %s: %v", body, f)
		}
	}
	tests := []struct {
		name, body, field, code string
	}{
		{"no name", contactChange(`,"name":"  ","phone_e164":"+201001234567"`), "changes[0].row.name", "required"},
		{"long name", contactChange(`,"name":"` + strings.Repeat("x", contactNameMax+1) + `","phone_e164":"+201001234567"`), "changes[0].row.name", "too_long"},
		{"number without country code", contactChange(`,"name":"Sara","phone_e164":"01001234567"`), "changes[0].row.phone_e164", "invalid"},
		{"number with spaces", contactChange(`,"name":"Sara","phone_e164":"+20 100 123 4567"`), "changes[0].row.phone_e164", "invalid"},
		{"number that does not exist", contactChange(`,"name":"Sara","phone_e164":"+2012"`), "changes[0].row.phone_e164", "invalid"},
		{"right length but an unassigned prefix", contactChange(`,"name":"Sara","phone_e164":"+201301234567"`), "changes[0].row.phone_e164", "invalid"},
		{"no number", contactChange(`,"name":"Sara"`), "changes[0].row.phone_e164", "invalid"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if f := validate(t, tc.body); f[tc.field] != tc.code {
				t.Errorf("fields = %v, want %s: %s", f, tc.field, tc.code)
			}
		})
	}
}
