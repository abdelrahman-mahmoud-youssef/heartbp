package assistant

import (
	"encoding/json/v2"
	"os"
	"reflect"
	"testing"
	"time"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/alerts"
)

const vectorZone = "Africa/Cairo"

type vectorReading struct {
	SystolicMmhg  int       `json:"systolic_mmhg"`
	DiastolicMmhg int       `json:"diastolic_mmhg"`
	PulseBpm      *int      `json:"pulse_bpm"`
	MeasuredAt    time.Time `json:"measured_at"`
}

type vectorTargets struct {
	SystolicUpperMmhg  int  `json:"systolic_upper_mmhg"`
	SystolicLowerMmhg  *int `json:"systolic_lower_mmhg"`
	DiastolicUpperMmhg int  `json:"diastolic_upper_mmhg"`
	DiastolicLowerMmhg *int `json:"diastolic_lower_mmhg"`
	PulseLowerBpm      *int `json:"pulse_lower_bpm"`
	PulseUpperBpm      *int `json:"pulse_upper_bpm"`
}

type vectorOne struct {
	SystolicMmhg  int       `json:"systolic_mmhg"`
	DiastolicMmhg int       `json:"diastolic_mmhg"`
	MeasuredAt    time.Time `json:"measured_at"`
}

type vectors struct {
	Insights []struct {
		Name     string          `json:"name"`
		Now      time.Time       `json:"now"`
		Readings []vectorReading `json:"readings"`
		Doses    []struct {
			ScheduledLocal string `json:"scheduled_local"`
			Status         string `json:"status"`
		} `json:"doses"`
		Expected []Insight `json:"expected"`
	} `json:"insights"`
	Summaries []struct {
		Name     string          `json:"name"`
		Today    string          `json:"today"`
		Days     int             `json:"days"`
		Targets  *vectorTargets  `json:"targets"`
		Readings []vectorReading `json:"readings"`
		Expected struct {
			From            string        `json:"from"`
			To              string        `json:"to"`
			Count           int           `json:"count"`
			Average         *Average      `json:"average"`
			AveragePulseBpm *int          `json:"average_pulse_bpm"`
			Highest         *vectorOne    `json:"highest"`
			Lowest          *vectorOne    `json:"lowest"`
			Results         []ResultCount `json:"results"`
		} `json:"expected"`
	} `json:"summaries"`
}

func loadVectors(t *testing.T) (vectors, *time.Location, Clinical) {
	t.Helper()
	raw, err := os.ReadFile("testdata/parity_cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var v vectors
	if err := json.Unmarshal(raw, &v); err != nil {
		t.Fatal(err)
	}
	loc, err := time.LoadLocation(vectorZone)
	if err != nil {
		t.Fatal(err)
	}
	clinical, err := LoadClinical()
	if err != nil {
		t.Fatal(err)
	}
	return v, loc, clinical
}

func (r vectorReading) local(loc *time.Location) Reading {
	return Reading{SystolicMmhg: r.SystolicMmhg, DiastolicMmhg: r.DiastolicMmhg, PulseBpm: r.PulseBpm, MeasuredAt: r.MeasuredAt.In(loc)}
}

func TestInsightsMatchTheMobileVectors(t *testing.T) {
	v, loc, clinical := loadVectors(t)
	if len(v.Insights) == 0 {
		t.Fatal("no insight vectors")
	}
	for _, tc := range v.Insights {
		t.Run(tc.Name, func(t *testing.T) {
			readings := make([]Reading, len(tc.Readings))
			for i, r := range tc.Readings {
				readings[i] = r.local(loc)
			}
			doses := make([]Dose, len(tc.Doses))
			for i, d := range tc.Doses {
				doses[i] = Dose{ScheduledLocal: d.ScheduledLocal, Status: d.Status}
			}
			got := ReadingInsights(readings, doses, tc.Now, clinical.Insights)
			if !reflect.DeepEqual(got, tc.Expected) {
				t.Fatalf("got %+v, want %+v", got, tc.Expected)
			}
		})
	}
}

func (t *vectorTargets) limits() *alerts.Targets {
	if t == nil {
		return nil
	}
	return &alerts.Targets{
		SystolicUpperMmhg: t.SystolicUpperMmhg, SystolicLowerMmhg: t.SystolicLowerMmhg,
		DiastolicUpperMmhg: t.DiastolicUpperMmhg, DiastolicLowerMmhg: t.DiastolicLowerMmhg,
		PulseLowerBpm: t.PulseLowerBpm, PulseUpperBpm: t.PulseUpperBpm,
	}
}

func one(r *StatusReading) *vectorOne {
	if r == nil {
		return nil
	}
	return &vectorOne{SystolicMmhg: r.SystolicMmhg, DiastolicMmhg: r.DiastolicMmhg, MeasuredAt: r.MeasuredAt.UTC()}
}

func TestSummaryMatchesTheMobileVectors(t *testing.T) {
	v, loc, clinical := loadVectors(t)
	rules := alerts.Rules(clinical.Defaults)
	if len(v.Summaries) == 0 {
		t.Fatal("no summary vectors")
	}
	for _, tc := range v.Summaries {
		t.Run(tc.Name, func(t *testing.T) {
			readings := make([]StatusReading, len(tc.Readings))
			for i, r := range tc.Readings {
				local := r.local(loc)
				findings := alerts.Evaluate(alerts.Reading{SystolicMmhg: local.SystolicMmhg, DiastolicMmhg: local.DiastolicMmhg, PulseBpm: local.PulseBpm}, tc.Targets.limits(), rules)
				readings[i] = StatusReading{Reading: local, Status: StatusOf(findings)}
			}
			s := Summarize(readings, tc.Today, tc.Days, clinical.Categories)
			want := tc.Expected
			if s.From != want.From || s.To != want.To || len(s.Readings) != want.Count ||
				!reflect.DeepEqual(s.Average, want.Average) || !reflect.DeepEqual(s.AveragePulseBpm, want.AveragePulseBpm) ||
				!reflect.DeepEqual(one(s.Highest), want.Highest) || !reflect.DeepEqual(one(s.Lowest), want.Lowest) ||
				!reflect.DeepEqual(s.Results, want.Results) {
				t.Fatalf("got from=%s to=%s count=%d avg=%+v pulse=%v high=%+v low=%+v results=%+v, want %+v",
					s.From, s.To, len(s.Readings), s.Average, s.AveragePulseBpm, one(s.Highest), one(s.Lowest), s.Results, want)
			}
		})
	}
}

func TestTheEmbeddedClinicalDataMatchesTheMobileFile(t *testing.T) {
	mobile, err := os.ReadFile("../../../mobile/assets/clinical/default_categories.json")
	if err != nil {
		t.Fatal(err)
	}
	if string(mobile) != string(defaultCategories) {
		t.Fatal("internal/assistant/default_categories.json differs from mobile/assets/clinical/default_categories.json; copy the mobile file")
	}
}

func TestCairoLoadsFromTheEmbeddedTimeZoneData(t *testing.T) {
	if _, err := time.LoadLocation(vectorZone); err != nil {
		t.Fatal(err)
	}
}
