package sync

import (
	"strings"
	"testing"
)

const (
	readingID = "0193a1b2-0000-7000-8000-000000000011"
	targetID  = "0193a1b2-0000-7000-8000-000000000012"
	auditID   = "0193a1b2-0000-7000-8000-000000000013"
)

func readingChange(fields string) string {
	return `{"changes":[{"entity":"bp_reading","base_version":0,"row":{"id":"` + readingID + `","created_at":"2026-11-28T08:00:00Z","measured_at":"2026-11-28T07:55:00Z","source":"manual"` + fields + `}}]}`
}

func targetChange(fields string) string {
	return `{"changes":[{"entity":"bp_target","base_version":0,"row":{"id":"` + targetID + `","created_at":"2026-11-28T08:00:00Z","effective_from":"2026-11-28T08:00:00Z"` + fields + `}}]}`
}

func auditChange(fields string) string {
	return `{"changes":[{"entity":"audit_event","base_version":0,"row":{"id":"` + auditID + `","created_at":"2026-11-28T08:00:00Z","occurred_at":"2026-11-28T08:00:00Z"` + fields + `}}]}`
}

func TestReadingValidation(t *testing.T) {
	valid := `,"systolic_mmhg":128,"diastolic_mmhg":82,"pulse_bpm":70,"time_zone":"Africa/Cairo","arm":"left","position":"sitting","note":"بعد الراحة"`
	for _, body := range []string{
		readingChange(valid),
		readingChange(`,"systolic_mmhg":285,"diastolic_mmhg":15,"pulse_bpm":35,"time_zone":"Africa/Cairo"`),
		readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80,"time_zone":"Asia/Riyadh"`),
	} {
		if f := validate(t, body); f != nil {
			t.Fatalf("valid reading %s: %v", body, f)
		}
	}
	tests := []struct {
		name, body, field, code string
	}{
		{"systolic above the cuff maximum", readingChange(`,"systolic_mmhg":300,"diastolic_mmhg":80,"time_zone":"Africa/Cairo"`), "changes[0].row.systolic_mmhg", "implausible"},
		{"diastolic of zero", readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":0,"time_zone":"Africa/Cairo"`), "changes[0].row.systolic_mmhg", "implausible"},
		{"systolic equal to diastolic", readingChange(`,"systolic_mmhg":90,"diastolic_mmhg":90,"time_zone":"Africa/Cairo"`), "changes[0].row.systolic_mmhg", "not_above_diastolic"},
		{"systolic below diastolic", readingChange(`,"systolic_mmhg":80,"diastolic_mmhg":120,"time_zone":"Africa/Cairo"`), "changes[0].row.systolic_mmhg", "not_above_diastolic"},
		{"pulse of zero", readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80,"pulse_bpm":0,"time_zone":"Africa/Cairo"`), "changes[0].row.pulse_bpm", "implausible"},
		{"pulse above the cap", readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80,"pulse_bpm":300,"time_zone":"Africa/Cairo"`), "changes[0].row.pulse_bpm", "implausible"},
		{"no time zone", readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80`), "changes[0].row.time_zone", "invalid"},
		{"unknown time zone", readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80,"time_zone":"Mars/Olympus"`), "changes[0].row.time_zone", "invalid"},
		{"server-local time zone", readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80,"time_zone":"Local"`), "changes[0].row.time_zone", "invalid"},
		{"unknown arm", readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80,"time_zone":"Africa/Cairo","arm":"both"`), "changes[0].row.arm", "invalid"},
		{"unknown position", readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80,"time_zone":"Africa/Cairo","position":"walking"`), "changes[0].row.position", "invalid"},
		{"unknown source", strings.Replace(readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80,"time_zone":"Africa/Cairo"`), `"manual"`, `"guess"`, 1), "changes[0].row.source", "invalid"},
		{"bluetooth source", strings.Replace(readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80,"time_zone":"Africa/Cairo"`), `"manual"`, `"bluetooth"`, 1), "changes[0].row.source", "invalid"},
		{"health import source", strings.Replace(readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80,"time_zone":"Africa/Cairo"`), `"manual"`, `"health_import"`, 1), "changes[0].row.source", "invalid"},
		{"long note", readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80,"time_zone":"Africa/Cairo","note":"` + strings.Repeat("x", noteMax+1) + `"`), "changes[0].row.note", "too_long"},
		{"no measurement time", strings.Replace(readingChange(`,"systolic_mmhg":120,"diastolic_mmhg":80,"time_zone":"Africa/Cairo"`), `"measured_at":"2026-11-28T07:55:00Z",`, "", 1), "changes[0].row.measured_at", "required"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if f := validate(t, tc.body); f[tc.field] != tc.code {
				t.Errorf("fields = %v, want %s: %s", f, tc.field, tc.code)
			}
		})
	}
}

func TestTargetValidation(t *testing.T) {
	full := `,"systolic_upper_mmhg":130,"systolic_lower_mmhg":100,"diastolic_upper_mmhg":80,"diastolic_lower_mmhg":60,"pulse_lower_bpm":50,"pulse_upper_bpm":100,"set_by":"patient"`
	for _, body := range []string{
		targetChange(full),
		targetChange(`,"systolic_upper_mmhg":140,"diastolic_upper_mmhg":90,"set_by":"patient"`),
	} {
		if f := validate(t, body); f != nil {
			t.Fatalf("valid target %s: %v", body, f)
		}
	}
	tests := []struct {
		name, body, field, code string
	}{
		{"a patient cannot claim a doctor set it", targetChange(`,"systolic_upper_mmhg":140,"diastolic_upper_mmhg":90,"set_by":"doctor"`), "changes[0].row.set_by", "invalid"},
		{"lower not below upper", targetChange(`,"systolic_upper_mmhg":130,"systolic_lower_mmhg":130,"diastolic_upper_mmhg":80,"set_by":"patient"`), "changes[0].row.systolic_lower_mmhg", "not_below_upper"},
		{"diastolic lower not below upper", targetChange(`,"systolic_upper_mmhg":130,"diastolic_upper_mmhg":80,"diastolic_lower_mmhg":85,"set_by":"patient"`), "changes[0].row.diastolic_lower_mmhg", "not_below_upper"},
		{"pulse range reversed", targetChange(`,"systolic_upper_mmhg":130,"diastolic_upper_mmhg":80,"pulse_lower_bpm":100,"pulse_upper_bpm":50,"set_by":"patient"`), "changes[0].row.pulse_lower_bpm", "not_below_upper"},
		{"systolic limit not above diastolic", targetChange(`,"systolic_upper_mmhg":80,"diastolic_upper_mmhg":90,"set_by":"patient"`), "changes[0].row.systolic_upper_mmhg", "not_above_diastolic"},
		{"limit above the cuff maximum", targetChange(`,"systolic_upper_mmhg":300,"diastolic_upper_mmhg":90,"set_by":"patient"`), "changes[0].row.systolic_upper_mmhg", "implausible"},
		{"pulse limit of zero", targetChange(`,"systolic_upper_mmhg":130,"diastolic_upper_mmhg":80,"pulse_lower_bpm":0,"set_by":"patient"`), "changes[0].row.pulse_lower_bpm", "implausible"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if f := validate(t, tc.body); f[tc.field] != tc.code {
				t.Errorf("fields = %v, want %s: %s", f, tc.field, tc.code)
			}
		})
	}
}

func TestAuditEventValidation(t *testing.T) {
	if f := validate(t, auditChange(`,"kind":"call_launched","ref_id":"`+readingID+`","actor":"patient"`)); f != nil {
		t.Fatalf("valid audit event: %v", f)
	}
	tests := []struct {
		name, body, field, code string
	}{
		{"unknown kind", auditChange(`,"kind":"reading_saved","actor":"patient"`), "changes[0].row.kind", "invalid"},
		{"a patient cannot write as a doctor", auditChange(`,"kind":"target_changed","actor":"doctor"`), "changes[0].row.actor", "invalid"},
		{"values are not part of an audit row", auditChange(`,"kind":"alert_raised","actor":"patient","systolic_mmhg":190`), "changes[0].row", "invalid"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if f := validate(t, tc.body); f[tc.field] != tc.code {
				t.Errorf("fields = %v, want %s: %s", f, tc.field, tc.code)
			}
		})
	}
}
