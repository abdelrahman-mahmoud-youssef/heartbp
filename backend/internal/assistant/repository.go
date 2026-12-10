package assistant

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/alerts"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
)

type Repository struct {
	q *dbgen.Queries
}

func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{q: dbgen.New(pool)}
}

type StoredTargets struct {
	alerts.Targets
	SetBy         string
	EffectiveFrom time.Time
}

type Medication struct {
	ID           uuid.UUID
	Name         string
	DoseText     string
	Instructions *string
}

type Schedule struct {
	MedicationID uuid.UUID
	TimeOfDay    string
	Weekdays     int
}

type StoredDose struct {
	Dose
	MedicationID uuid.UUID
	ScheduledAt  time.Time
}

var zones sync.Map

func location(name string) (*time.Location, error) {
	if loc, ok := zones.Load(name); ok {
		return loc.(*time.Location), nil
	}
	loc, err := time.LoadLocation(name)
	if err != nil {
		return nil, fmt.Errorf("load time zone: %w", err)
	}
	zones.Store(name, loc)
	return loc, nil
}

func intPtr(v *int16) *int {
	if v == nil {
		return nil
	}
	n := int(*v)
	return &n
}

func stored(systolic, diastolic int16, pulse *int16, at time.Time, zone string) (Reading, error) {
	loc, err := location(zone)
	if err != nil {
		return Reading{}, err
	}
	return Reading{SystolicMmhg: int(systolic), DiastolicMmhg: int(diastolic), PulseBpm: intPtr(pulse), MeasuredAt: at.In(loc)}, nil
}

func (r *Repository) LatestReading(ctx context.Context, patientID uuid.UUID) (Reading, bool, error) {
	row, err := r.q.AssistantLatestReading(ctx, patientID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Reading{}, false, nil
	}
	if err != nil {
		return Reading{}, false, fmt.Errorf("latest reading: %w", err)
	}
	reading, err := stored(row.SystolicMmhg, row.DiastolicMmhg, row.PulseBpm, row.MeasuredAt, row.TimeZone)
	return reading, err == nil, err
}

func (r *Repository) ReadingsBetween(ctx context.Context, patientID uuid.UUID, from, to time.Time) ([]Reading, error) {
	rows, err := r.q.AssistantReadingsBetween(ctx, dbgen.AssistantReadingsBetweenParams{PatientID: patientID, FromAt: from, ToAt: to})
	if err != nil {
		return nil, fmt.Errorf("readings between: %w", err)
	}
	readings := make([]Reading, len(rows))
	for i, row := range rows {
		if readings[i], err = stored(row.SystolicMmhg, row.DiastolicMmhg, row.PulseBpm, row.MeasuredAt, row.TimeZone); err != nil {
			return nil, err
		}
	}
	return readings, nil
}

func (r *Repository) CurrentTargets(ctx context.Context, patientID uuid.UUID, at time.Time) (*StoredTargets, error) {
	row, err := r.q.AssistantCurrentTargets(ctx, dbgen.AssistantCurrentTargetsParams{PatientID: patientID, At: at})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("current targets: %w", err)
	}
	return &StoredTargets{
		Targets: alerts.Targets{
			SystolicUpperMmhg: int(row.SystolicUpperMmhg), SystolicLowerMmhg: intPtr(row.SystolicLowerMmhg),
			DiastolicUpperMmhg: int(row.DiastolicUpperMmhg), DiastolicLowerMmhg: intPtr(row.DiastolicLowerMmhg),
			PulseLowerBpm: intPtr(row.PulseLowerBpm), PulseUpperBpm: intPtr(row.PulseUpperBpm),
		},
		SetBy:         row.SetBy,
		EffectiveFrom: row.EffectiveFrom,
	}, nil
}

func (r *Repository) ActiveMedications(ctx context.Context, patientID uuid.UUID) ([]Medication, []Schedule, error) {
	meds, err := r.q.AssistantActiveMedications(ctx, patientID)
	if err != nil {
		return nil, nil, fmt.Errorf("active medications: %w", err)
	}
	rows, err := r.q.AssistantSchedules(ctx, patientID)
	if err != nil {
		return nil, nil, fmt.Errorf("medication schedules: %w", err)
	}
	medications := make([]Medication, len(meds))
	for i, m := range meds {
		medications[i] = Medication{ID: m.ID, Name: m.Name, DoseText: m.DoseText, Instructions: m.Instructions}
	}
	schedules := make([]Schedule, len(rows))
	for i, s := range rows {
		schedules[i] = Schedule{MedicationID: s.MedicationID, TimeOfDay: s.TimeOfDay, Weekdays: int(s.Weekdays)}
	}
	return medications, schedules, nil
}

// Doses returns the doses scheduled from fromDate up to, not including, toDate (local dates).
func (r *Repository) Doses(ctx context.Context, patientID uuid.UUID, fromDate, toDate string) ([]StoredDose, error) {
	rows, err := r.q.AssistantDoseEvents(ctx, dbgen.AssistantDoseEventsParams{PatientID: patientID, FromLocal: fromDate, ToLocal: toDate})
	if err != nil {
		return nil, fmt.Errorf("dose events: %w", err)
	}
	doses := make([]StoredDose, len(rows))
	for i, d := range rows {
		doses[i] = StoredDose{Dose: Dose{ScheduledLocal: d.ScheduledLocal, Status: d.Status}, MedicationID: d.MedicationID, ScheduledAt: d.ScheduledAt}
	}
	return doses, nil
}
