package sync

import (
	"time"
	"uuid"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/readings"
)

const (
	EntityReading    = "bp_reading"
	EntityTarget     = "bp_target"
	EntityAuditEvent = "audit_event"

	noteMax = 500

	setByPatient = "patient"
	setByDoctor  = "doctor"
	actorPatient = "patient"
)

var (
	arms           = map[string]bool{"left": true, "right": true}
	positions      = map[string]bool{"sitting": true, "standing": true, "lying": true}
	readingSources = map[string]bool{"manual": true, "bluetooth": true, "health_import": true}
	auditKinds     = map[string]bool{
		"alert_raised": true, "alert_delivered": true, "emergency_started": true, "contact_notified": true,
		"call_launched": true, "emergency_ended": true, "target_changed": true,
	}
)

type ReadingRow struct {
	ID            uuid.UUID  `json:"id"`
	SystolicMmhg  int16      `json:"systolic_mmhg"`
	DiastolicMmhg int16      `json:"diastolic_mmhg"`
	PulseBpm      *int16     `json:"pulse_bpm"`
	MeasuredAt    time.Time  `json:"measured_at"`
	TimeZone      string     `json:"time_zone"`
	Arm           *string    `json:"arm"`
	Position      *string    `json:"position"`
	Source        string     `json:"source"`
	Note          *string    `json:"note"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
	DeletedAt     *time.Time `json:"deleted_at"`
	Version       int64      `json:"version"`
}

type TargetRow struct {
	ID                 uuid.UUID  `json:"id"`
	SystolicUpperMmhg  int16      `json:"systolic_upper_mmhg"`
	SystolicLowerMmhg  *int16     `json:"systolic_lower_mmhg"`
	DiastolicUpperMmhg int16      `json:"diastolic_upper_mmhg"`
	DiastolicLowerMmhg *int16     `json:"diastolic_lower_mmhg"`
	PulseLowerBpm      *int16     `json:"pulse_lower_bpm"`
	PulseUpperBpm      *int16     `json:"pulse_upper_bpm"`
	SetBy              string     `json:"set_by"`
	EffectiveFrom      time.Time  `json:"effective_from"`
	CreatedAt          time.Time  `json:"created_at"`
	UpdatedAt          time.Time  `json:"updated_at"`
	DeletedAt          *time.Time `json:"deleted_at"`
	Version            int64      `json:"version"`
}

// Audit rows are never changed, so every stored row is version 1.
type AuditEventRow struct {
	ID         uuid.UUID  `json:"id"`
	Kind       string     `json:"kind"`
	RefID      *uuid.UUID `json:"ref_id"`
	Actor      string     `json:"actor"`
	OccurredAt time.Time  `json:"occurred_at"`
	CreatedAt  time.Time  `json:"created_at"`
	Version    int64      `json:"version"`
}

func (r *ReadingRow) validate(errs fieldErrors, prefix string) {
	errs.check(r.ID != uuid.UUID{}, prefix+"id", "required")
	pressureOK, orderOK, pulseOK := readings.Plausible(r.SystolicMmhg, r.DiastolicMmhg, r.PulseBpm)
	errs.check(pressureOK, prefix+"systolic_mmhg", "implausible")
	errs.check(orderOK, prefix+"systolic_mmhg", "not_above_diastolic")
	errs.check(pulseOK, prefix+"pulse_bpm", "implausible")
	errs.check(!r.MeasuredAt.IsZero(), prefix+"measured_at", "required")
	errs.check(validTimeZone(r.TimeZone), prefix+"time_zone", "invalid")
	errs.check(r.Arm == nil || arms[*r.Arm], prefix+"arm", "invalid")
	errs.check(r.Position == nil || positions[*r.Position], prefix+"position", "invalid")
	errs.check(readingSources[r.Source], prefix+"source", "invalid")
	if r.Note != nil {
		text(errs, prefix+"note", *r.Note, noteMax, false)
	}
	errs.check(!r.CreatedAt.IsZero(), prefix+"created_at", "required")
}

// A patient can push only targets they entered; doctor-set targets come from the doctor's side.
func (t *TargetRow) validate(errs fieldErrors, prefix string) {
	errs.check(t.ID != uuid.UUID{}, prefix+"id", "required")
	limit := func(field string, v int16) {
		errs.check(v >= readings.PressureMinMmhg && v <= readings.PressureMaxMmhg, prefix+field, "implausible")
	}
	optionalLimit := func(field string, v *int16, lowest, highest int16) {
		errs.check(v == nil || (*v >= lowest && *v <= highest), prefix+field, "implausible")
	}
	limit("systolic_upper_mmhg", t.SystolicUpperMmhg)
	limit("diastolic_upper_mmhg", t.DiastolicUpperMmhg)
	optionalLimit("systolic_lower_mmhg", t.SystolicLowerMmhg, readings.PressureMinMmhg, readings.PressureMaxMmhg)
	optionalLimit("diastolic_lower_mmhg", t.DiastolicLowerMmhg, readings.PressureMinMmhg, readings.PressureMaxMmhg)
	optionalLimit("pulse_lower_bpm", t.PulseLowerBpm, readings.PulseMinBpm, readings.PulseMaxBpm)
	optionalLimit("pulse_upper_bpm", t.PulseUpperBpm, readings.PulseMinBpm, readings.PulseMaxBpm)
	errs.check(t.SystolicLowerMmhg == nil || *t.SystolicLowerMmhg < t.SystolicUpperMmhg, prefix+"systolic_lower_mmhg", "not_below_upper")
	errs.check(t.DiastolicLowerMmhg == nil || *t.DiastolicLowerMmhg < t.DiastolicUpperMmhg, prefix+"diastolic_lower_mmhg", "not_below_upper")
	errs.check(t.PulseLowerBpm == nil || t.PulseUpperBpm == nil || *t.PulseLowerBpm < *t.PulseUpperBpm, prefix+"pulse_lower_bpm", "not_below_upper")
	errs.check(t.SystolicUpperMmhg > t.DiastolicUpperMmhg, prefix+"systolic_upper_mmhg", "not_above_diastolic")
	errs.check(t.SetBy == setByPatient, prefix+"set_by", "invalid")
	errs.check(!t.EffectiveFrom.IsZero(), prefix+"effective_from", "required")
	errs.check(!t.CreatedAt.IsZero(), prefix+"created_at", "required")
}

func (a *AuditEventRow) validate(errs fieldErrors, prefix string) {
	errs.check(a.ID != uuid.UUID{}, prefix+"id", "required")
	errs.check(auditKinds[a.Kind], prefix+"kind", "invalid")
	errs.check(a.Actor == actorPatient, prefix+"actor", "invalid")
	errs.check(!a.OccurredAt.IsZero(), prefix+"occurred_at", "required")
	errs.check(!a.CreatedAt.IsZero(), prefix+"created_at", "required")
}

// The zone is how the patient's local time is shown later, so it must be one the server can load.
func validTimeZone(name string) bool {
	if name == "" || name == "Local" {
		return false
	}
	_, err := time.LoadLocation(name)
	return err == nil
}

func readingRow(r dbgen.BpReading) *ReadingRow {
	return &ReadingRow{
		ID: r.ID, SystolicMmhg: r.SystolicMmhg, DiastolicMmhg: r.DiastolicMmhg, PulseBpm: r.PulseBpm,
		MeasuredAt: r.MeasuredAt.UTC(), TimeZone: r.TimeZone, Arm: r.Arm, Position: r.Position, Source: r.Source,
		Note: r.Note, CreatedAt: r.CreatedAt.UTC(), UpdatedAt: r.UpdatedAt.UTC(), DeletedAt: utc(r.DeletedAt), Version: r.Version,
	}
}

func targetRow(t dbgen.BpTarget) *TargetRow {
	return &TargetRow{
		ID: t.ID, SystolicUpperMmhg: t.SystolicUpperMmhg, SystolicLowerMmhg: t.SystolicLowerMmhg,
		DiastolicUpperMmhg: t.DiastolicUpperMmhg, DiastolicLowerMmhg: t.DiastolicLowerMmhg,
		PulseLowerBpm: t.PulseLowerBpm, PulseUpperBpm: t.PulseUpperBpm, SetBy: t.SetBy,
		EffectiveFrom: t.EffectiveFrom.UTC(), CreatedAt: t.CreatedAt.UTC(), UpdatedAt: t.UpdatedAt.UTC(),
		DeletedAt: utc(t.DeletedAt), Version: t.Version,
	}
}

func auditEventRow(a dbgen.AuditEvent) *AuditEventRow {
	return &AuditEventRow{
		ID: a.ID, Kind: a.Kind, RefID: a.RefID, Actor: a.Actor,
		OccurredAt: a.OccurredAt.UTC(), CreatedAt: a.CreatedAt.UTC(), Version: 1,
	}
}
