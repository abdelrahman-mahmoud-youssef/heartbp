package sync

import (
	"encoding/json/jsontext"
	"encoding/json/v2"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/httpx"
)

const (
	EntityMedication = "medication"
	EntitySchedule   = "medication_schedule"
	EntityDoseEvent  = "dose_event"

	nameMax         = 100
	doseTextMax     = 200
	instructionsMax = 500

	dateLayout      = "2006-01-02"
	localTimeLayout = "2006-01-02T15:04"
)

var timeOfDay = regexp.MustCompile(`^([01][0-9]|2[0-3]):[0-5][0-9]$`)

type MedicationRow struct {
	ID           uuid.UUID  `json:"id"`
	Name         string     `json:"name"`
	DoseText     string     `json:"dose_text"`
	Instructions *string    `json:"instructions"`
	StartDate    string     `json:"start_date"`
	EndDate      *string    `json:"end_date"`
	Active       bool       `json:"active"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
	DeletedAt    *time.Time `json:"deleted_at"`
	Version      int64      `json:"version"`
}

type ScheduleRow struct {
	ID           uuid.UUID  `json:"id"`
	MedicationID uuid.UUID  `json:"medication_id"`
	TimeOfDay    string     `json:"time_of_day"`
	Weekdays     int16      `json:"weekdays"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
	DeletedAt    *time.Time `json:"deleted_at"`
	Version      int64      `json:"version"`
}

type DoseEventRow struct {
	ID             uuid.UUID  `json:"id"`
	MedicationID   uuid.UUID  `json:"medication_id"`
	ScheduleID     uuid.UUID  `json:"schedule_id"`
	ScheduledLocal string     `json:"scheduled_local"`
	ScheduledAt    time.Time  `json:"scheduled_at"`
	Status         string     `json:"status"`
	ActedAt        *time.Time `json:"acted_at"`
	CreatedAt      time.Time  `json:"created_at"`
	UpdatedAt      time.Time  `json:"updated_at"`
	DeletedAt      *time.Time `json:"deleted_at"`
	Version        int64      `json:"version"`
}

type pushRequest struct {
	Changes []pushChange `json:"changes"`
}

type pushChange struct {
	Entity      string         `json:"entity"`
	BaseVersion int64          `json:"base_version"`
	Row         jsontext.Value `json:"row"`
	medication  *MedicationRow
	schedule    *ScheduleRow
	doseEvent   *DoseEventRow
	reading     *ReadingRow
	target      *TargetRow
	auditEvent  *AuditEventRow
	contact     *EmergencyContactRow
}

type fieldErrors map[string]string

func (f fieldErrors) check(ok bool, field, code string) {
	if !ok {
		if _, seen := f[field]; !seen {
			f[field] = code
		}
	}
}

func (r *pushRequest) Validate() error {
	errs := fieldErrors{}
	for i := range r.Changes {
		r.Changes[i].validate(errs, fmt.Sprintf("changes[%d].", i))
	}
	if len(errs) > 0 {
		return httpx.ValidationError(errs)
	}
	return nil
}

func (c *pushChange) validate(errs fieldErrors, prefix string) {
	errs.check(c.BaseVersion >= 0, prefix+"base_version", "invalid")
	var target any
	switch c.Entity {
	case EntityMedication:
		c.medication = &MedicationRow{}
		target = c.medication
	case EntitySchedule:
		c.schedule = &ScheduleRow{}
		target = c.schedule
	case EntityDoseEvent:
		c.doseEvent = &DoseEventRow{}
		target = c.doseEvent
	case EntityReading:
		c.reading = &ReadingRow{}
		target = c.reading
	case EntityTarget:
		c.target = &TargetRow{}
		target = c.target
	case EntityAuditEvent:
		c.auditEvent = &AuditEventRow{}
		target = c.auditEvent
	case EntityEmergencyContact:
		c.contact = &EmergencyContactRow{}
		target = c.contact
	default:
		errs.check(false, prefix+"entity", "invalid")
		return
	}
	if err := json.Unmarshal(c.Row, target, json.RejectUnknownMembers(true)); err != nil {
		errs.check(false, prefix+"row", "invalid")
		return
	}
	prefix += "row."
	switch {
	case c.medication != nil:
		c.medication.validate(errs, prefix)
	case c.schedule != nil:
		c.schedule.validate(errs, prefix)
	case c.doseEvent != nil:
		c.doseEvent.validate(errs, prefix)
	case c.reading != nil:
		c.reading.validate(errs, prefix)
	case c.target != nil:
		c.target.validate(errs, prefix)
	case c.contact != nil:
		c.contact.validate(errs, prefix)
	default:
		c.auditEvent.validate(errs, prefix)
	}
}

func (m *MedicationRow) validate(errs fieldErrors, prefix string) {
	errs.check(m.ID != uuid.UUID{}, prefix+"id", "required")
	text(errs, prefix+"name", m.Name, nameMax, true)
	text(errs, prefix+"dose_text", m.DoseText, doseTextMax, true)
	if m.Instructions != nil {
		text(errs, prefix+"instructions", *m.Instructions, instructionsMax, false)
	}
	start, startOK := canonical(dateLayout, m.StartDate)
	errs.check(startOK, prefix+"start_date", "invalid")
	if m.EndDate != nil {
		end, ok := canonical(dateLayout, *m.EndDate)
		errs.check(ok, prefix+"end_date", "invalid")
		errs.check(!ok || !startOK || !end.Before(start), prefix+"end_date", "before_start")
	}
	errs.check(!m.CreatedAt.IsZero(), prefix+"created_at", "required")
}

func (s *ScheduleRow) validate(errs fieldErrors, prefix string) {
	errs.check(s.ID != uuid.UUID{}, prefix+"id", "required")
	errs.check(s.MedicationID != uuid.UUID{}, prefix+"medication_id", "required")
	errs.check(timeOfDay.MatchString(s.TimeOfDay), prefix+"time_of_day", "invalid")
	errs.check(s.Weekdays >= 1 && s.Weekdays <= 127, prefix+"weekdays", "invalid")
	errs.check(!s.CreatedAt.IsZero(), prefix+"created_at", "required")
}

func (d *DoseEventRow) validate(errs fieldErrors, prefix string) {
	errs.check(d.ID != uuid.UUID{}, prefix+"id", "required")
	errs.check(d.MedicationID != uuid.UUID{}, prefix+"medication_id", "required")
	errs.check(d.ScheduleID != uuid.UUID{}, prefix+"schedule_id", "required")
	_, ok := canonical(localTimeLayout, d.ScheduledLocal)
	errs.check(ok, prefix+"scheduled_local", "invalid")
	errs.check(!d.ScheduledAt.IsZero(), prefix+"scheduled_at", "required")
	errs.check(doseStatuses[d.Status], prefix+"status", "invalid")
	errs.check(!d.CreatedAt.IsZero(), prefix+"created_at", "required")
}

// time.Parse accepts a one-digit hour; a second spelling of the same slot would defeat the unique key.
func canonical(layout, value string) (time.Time, bool) {
	t, err := time.Parse(layout, value)
	return t, err == nil && t.Format(layout) == value
}

// Text is checked but stored exactly as entered: dose wording is clinical and never normalized.
func text(errs fieldErrors, field, value string, maxRunes int, required bool) {
	if required {
		errs.check(strings.TrimSpace(value) != "", field, "required")
	}
	errs.check(utf8.RuneCountInString(value) <= maxRunes, field, "too_long")
}

func dateString(t time.Time) string { return t.Format(dateLayout) }

func mustDate(s string) time.Time {
	t, _ := time.Parse(dateLayout, s)
	return t
}

func utc(t *time.Time) *time.Time {
	if t == nil {
		return nil
	}
	u := t.UTC()
	return &u
}

func medicationRow(m dbgen.Medication) *MedicationRow {
	row := &MedicationRow{
		ID: m.ID, Name: m.Name, DoseText: m.DoseText, Instructions: m.Instructions,
		StartDate: dateString(m.StartDate), Active: m.Active,
		CreatedAt: m.CreatedAt.UTC(), UpdatedAt: m.UpdatedAt.UTC(), DeletedAt: utc(m.DeletedAt), Version: m.Version,
	}
	if m.EndDate != nil {
		end := dateString(*m.EndDate)
		row.EndDate = &end
	}
	return row
}

func scheduleRow(s dbgen.MedicationSchedule) *ScheduleRow {
	return &ScheduleRow{
		ID: s.ID, MedicationID: s.MedicationID, TimeOfDay: s.TimeOfDay, Weekdays: s.Weekdays,
		CreatedAt: s.CreatedAt.UTC(), UpdatedAt: s.UpdatedAt.UTC(), DeletedAt: utc(s.DeletedAt), Version: s.Version,
	}
}

func doseEventRow(d dbgen.DoseEvent) *DoseEventRow {
	return &DoseEventRow{
		ID: d.ID, MedicationID: d.MedicationID, ScheduleID: d.ScheduleID, ScheduledLocal: d.ScheduledLocal,
		ScheduledAt: d.ScheduledAt.UTC(), Status: d.Status, ActedAt: utc(d.ActedAt),
		CreatedAt: d.CreatedAt.UTC(), UpdatedAt: d.UpdatedAt.UTC(), DeletedAt: utc(d.DeletedAt), Version: d.Version,
	}
}
