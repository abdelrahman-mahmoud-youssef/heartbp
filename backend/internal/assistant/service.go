package assistant

import (
	"context"
	"slices"
	"time"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/alerts"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth"
)

// DisclaimerKey names the app's standard medical disclaimer; clients show their own localized text for it.
const DisclaimerKey = "clinical.about.disclaimer"

// Readings without a stored zone are read in Egypt's zone, where the app is offered.
const defaultTimeZone = "Africa/Cairo"

var Periods = []int{7, 30, 90}

// InputError is a tool argument the caller can correct; Code is stable.
type InputError struct{ Code string }

func (e *InputError) Error() string { return e.Code }

var (
	ErrPeriod     = &InputError{Code: "period_invalid"}
	ErrImpossible = &InputError{Code: "reading_impossible"}
)

type Service struct {
	repo     *Repository
	clinical Clinical
	rules    []alerts.Rule
	now      func() time.Time
}

func NewService(repo *Repository, clinical Clinical, now func() time.Time) *Service {
	return &Service{repo: repo, clinical: clinical, rules: alerts.Rules(clinical.Defaults), now: now}
}

type ReadingView struct {
	SystolicMmhg    int      `json:"systolic_mmhg"`
	DiastolicMmhg   int      `json:"diastolic_mmhg"`
	PulseBpm        *int     `json:"pulse_bpm,omitempty"`
	MeasuredAtLocal string   `json:"measured_at_local"`
	TimeZone        string   `json:"time_zone"`
	Status          Status   `json:"status"`
	Findings        []string `json:"findings"`
}

type LatestReadingResult struct {
	Found         bool         `json:"found"`
	Reading       *ReadingView `json:"reading,omitempty"`
	TargetsSet    bool         `json:"targets_set"`
	DisclaimerKey string       `json:"disclaimer_key"`
}

type SummaryResult struct {
	PeriodDays      int           `json:"period_days"`
	From            string        `json:"from"`
	To              string        `json:"to"`
	Count           int           `json:"count"`
	Average         *Average      `json:"average"`
	AveragePulseBpm *int          `json:"average_pulse_bpm"`
	Highest         *ReadingView  `json:"highest"`
	Lowest          *ReadingView  `json:"lowest"`
	Results         []ResultCount `json:"results"`
	TargetsSet      bool          `json:"targets_set"`
	DisclaimerKey   string        `json:"disclaimer_key"`
}

type ClassifyInput struct {
	SystolicMmhg  int  `json:"systolic_mmhg"`
	DiastolicMmhg int  `json:"diastolic_mmhg"`
	PulseBpm      *int `json:"pulse_bpm,omitempty"`
}

type ClassifyResult struct {
	Status            Status   `json:"status"`
	Findings          []string `json:"findings"`
	NeedsConfirmation bool     `json:"needs_confirmation"`
	TargetsSet        bool     `json:"targets_set"`
	DisclaimerKey     string   `json:"disclaimer_key"`
}

type TargetsResult struct {
	Set                bool   `json:"set"`
	SystolicUpperMmhg  *int   `json:"systolic_upper_mmhg,omitempty"`
	SystolicLowerMmhg  *int   `json:"systolic_lower_mmhg,omitempty"`
	DiastolicUpperMmhg *int   `json:"diastolic_upper_mmhg,omitempty"`
	DiastolicLowerMmhg *int   `json:"diastolic_lower_mmhg,omitempty"`
	PulseLowerBpm      *int   `json:"pulse_lower_bpm,omitempty"`
	PulseUpperBpm      *int   `json:"pulse_upper_bpm,omitempty"`
	SetBy              string `json:"set_by,omitempty"`
}

type ScheduleView struct {
	TimeOfDay string `json:"time_of_day"`
	Weekdays  []int  `json:"weekdays"`
}

type MedicationView struct {
	Name         string         `json:"name"`
	DoseText     string         `json:"dose_text"`
	Instructions *string        `json:"instructions,omitempty"`
	Schedules    []ScheduleView `json:"schedules"`
	Taken        int            `json:"taken"`
	Skipped      int            `json:"skipped"`
	Missed       int            `json:"missed"`
}

type MedicationsResult struct {
	PeriodDays  int              `json:"period_days"`
	From        string           `json:"from"`
	To          string           `json:"to"`
	Medications []MedicationView `json:"medications"`
	Coverage    string           `json:"coverage"`
}

type InsightsResult struct {
	WindowDays    int       `json:"window_days"`
	Insights      []Insight `json:"insights"`
	DisclaimerKey string    `json:"disclaimer_key"`
}

func checkPeriod(days int) error {
	if !slices.Contains(Periods, days) {
		return ErrPeriod
	}
	return nil
}

func (s *Service) targets(ctx context.Context) (*StoredTargets, error) {
	return s.repo.CurrentTargets(ctx, auth.PatientID(ctx), s.now())
}

func limits(t *StoredTargets) *alerts.Targets {
	if t == nil {
		return nil
	}
	return &t.Targets
}

func (s *Service) view(r Reading, t *StoredTargets) ReadingView {
	findings := alerts.Evaluate(alerts.Reading{SystolicMmhg: r.SystolicMmhg, DiastolicMmhg: r.DiastolicMmhg, PulseBpm: r.PulseBpm}, limits(t), s.rules)
	names := make([]string, len(findings))
	for i, f := range findings {
		names[i] = f.String()
	}
	return ReadingView{
		SystolicMmhg: r.SystolicMmhg, DiastolicMmhg: r.DiastolicMmhg, PulseBpm: r.PulseBpm,
		MeasuredAtLocal: r.MeasuredAt.Format("2006-01-02T15:04"), TimeZone: r.MeasuredAt.Location().String(),
		Status: StatusOf(findings), Findings: names,
	}
}

// today is the patient's local date, in the zone of their latest reading.
func (s *Service) today(ctx context.Context) (string, error) {
	zone := defaultTimeZone
	latest, found, err := s.repo.LatestReading(ctx, auth.PatientID(ctx))
	if err != nil {
		return "", err
	}
	if found {
		zone = latest.MeasuredAt.Location().String()
	}
	loc, err := location(zone)
	if err != nil {
		return "", err
	}
	return s.now().In(loc).Format(time.DateOnly), nil
}

func (s *Service) LatestReading(ctx context.Context) (LatestReadingResult, error) {
	reading, found, err := s.repo.LatestReading(ctx, auth.PatientID(ctx))
	if err != nil {
		return LatestReadingResult{}, err
	}
	t, err := s.targets(ctx)
	if err != nil {
		return LatestReadingResult{}, err
	}
	result := LatestReadingResult{Found: found, TargetsSet: t != nil, DisclaimerKey: DisclaimerKey}
	if found {
		v := s.view(reading, t)
		result.Reading = &v
	}
	return result, nil
}

func (s *Service) ReadingsSummary(ctx context.Context, days int) (SummaryResult, error) {
	if err := checkPeriod(days); err != nil {
		return SummaryResult{}, err
	}
	today, err := s.today(ctx)
	if err != nil {
		return SummaryResult{}, err
	}
	now := s.now()
	stored, err := s.repo.ReadingsBetween(ctx, auth.PatientID(ctx), now.Add(-time.Duration(days+2)*day), now.Add(day))
	if err != nil {
		return SummaryResult{}, err
	}
	t, err := s.targets(ctx)
	if err != nil {
		return SummaryResult{}, err
	}
	readings := make([]StatusReading, len(stored))
	for i, r := range stored {
		readings[i] = StatusReading{Reading: r, Status: s.view(r, t).Status}
	}
	summary := Summarize(readings, today, days, s.clinical.Categories)
	one := func(r *StatusReading) *ReadingView {
		if r == nil {
			return nil
		}
		v := s.view(r.Reading, t)
		return &v
	}
	return SummaryResult{
		PeriodDays: days, From: summary.From, To: summary.To, Count: len(summary.Readings),
		Average: summary.Average, AveragePulseBpm: summary.AveragePulseBpm,
		Highest: one(summary.Highest), Lowest: one(summary.Lowest), Results: summary.Results,
		TargetsSet: t != nil, DisclaimerKey: DisclaimerKey,
	}, nil
}

func within(v, lowest, highest int) bool {
	return v >= lowest && v <= highest
}

func (s *Service) ClassifyReading(ctx context.Context, in ClassifyInput) (ClassifyResult, error) {
	reject, confirm := s.clinical.Reject, s.clinical.Confirm
	pulseIn := func(tier PlausibilityTier) bool {
		return in.PulseBpm == nil || within(*in.PulseBpm, tier.PulseMinBpm, tier.PulseMaxBpm)
	}
	pressureIn := func(tier PlausibilityTier) bool {
		return within(in.SystolicMmhg, tier.PressureMinMmhg, tier.PressureMaxMmhg) &&
			within(in.DiastolicMmhg, tier.PressureMinMmhg, tier.PressureMaxMmhg)
	}
	if !pressureIn(reject) || !pulseIn(reject) || in.SystolicMmhg <= in.DiastolicMmhg {
		return ClassifyResult{}, ErrImpossible
	}
	t, err := s.targets(ctx)
	if err != nil {
		return ClassifyResult{}, err
	}
	v := s.view(Reading{SystolicMmhg: in.SystolicMmhg, DiastolicMmhg: in.DiastolicMmhg, PulseBpm: in.PulseBpm}, t)
	return ClassifyResult{
		Status: v.Status, Findings: v.Findings,
		NeedsConfirmation: !pressureIn(confirm) || !pulseIn(confirm),
		TargetsSet:        t != nil, DisclaimerKey: DisclaimerKey,
	}, nil
}

func (s *Service) Targets(ctx context.Context) (TargetsResult, error) {
	t, err := s.targets(ctx)
	if err != nil || t == nil {
		return TargetsResult{}, err
	}
	return TargetsResult{
		Set:               true,
		SystolicUpperMmhg: &t.SystolicUpperMmhg, SystolicLowerMmhg: t.SystolicLowerMmhg,
		DiastolicUpperMmhg: &t.DiastolicUpperMmhg, DiastolicLowerMmhg: t.DiastolicLowerMmhg,
		PulseLowerBpm: t.PulseLowerBpm, PulseUpperBpm: t.PulseUpperBpm, SetBy: t.SetBy,
	}, nil
}

// effective applies the app's rule: a pending dose counts as missed once missed_after_minutes have passed.
func (s *Service) effective(d StoredDose) Dose {
	if d.Status == "pending" && !d.ScheduledAt.After(s.now().Add(-s.clinical.MissedAfter)) {
		d.Status = "missed"
	}
	return d.Dose
}

func weekdays(mask int) []int {
	days := []int{}
	for d := range 7 {
		if mask&(1<<d) != 0 {
			days = append(days, d)
		}
	}
	return days
}

func (s *Service) Medications(ctx context.Context, days int) (MedicationsResult, error) {
	if err := checkPeriod(days); err != nil {
		return MedicationsResult{}, err
	}
	today, err := s.today(ctx)
	if err != nil {
		return MedicationsResult{}, err
	}
	patientID := auth.PatientID(ctx)
	medications, schedules, err := s.repo.ActiveMedications(ctx, patientID)
	if err != nil {
		return MedicationsResult{}, err
	}
	from := addDays(today, 1-days)
	doses, err := s.repo.Doses(ctx, patientID, from, addDays(today, 1))
	if err != nil {
		return MedicationsResult{}, err
	}
	views := make([]MedicationView, len(medications))
	for i, m := range medications {
		v := MedicationView{Name: m.Name, DoseText: m.DoseText, Instructions: m.Instructions, Schedules: []ScheduleView{}}
		for _, sc := range schedules {
			if sc.MedicationID == m.ID {
				v.Schedules = append(v.Schedules, ScheduleView{TimeOfDay: sc.TimeOfDay, Weekdays: weekdays(sc.Weekdays)})
			}
		}
		for _, d := range doses {
			if d.MedicationID != m.ID {
				continue
			}
			switch s.effective(d).Status {
			case "taken":
				v.Taken++
			case "skipped":
				v.Skipped++
			case "missed":
				v.Missed++
			}
		}
		views[i] = v
	}
	return MedicationsResult{PeriodDays: days, From: from, To: today, Medications: views, Coverage: "doses_synced_from_the_patients_phone"}, nil
}

func (s *Service) Insights(ctx context.Context) (InsightsResult, error) {
	now := s.now()
	window := time.Duration(s.clinical.Insights.WindowDays) * day
	patientID := auth.PatientID(ctx)
	stored, err := s.repo.ReadingsBetween(ctx, patientID, now.Add(-window), now)
	if err != nil {
		return InsightsResult{}, err
	}
	today, err := s.today(ctx)
	if err != nil {
		return InsightsResult{}, err
	}
	doses, err := s.repo.Doses(ctx, patientID, addDays(today, -s.clinical.Insights.WindowDays-1), addDays(today, 1))
	if err != nil {
		return InsightsResult{}, err
	}
	effective := make([]Dose, len(doses))
	for i, d := range doses {
		effective[i] = s.effective(d)
	}
	return InsightsResult{
		WindowDays:    s.clinical.Insights.WindowDays,
		Insights:      ReadingInsights(stored, effective, now, s.clinical.Insights),
		DisclaimerKey: DisclaimerKey,
	}, nil
}
