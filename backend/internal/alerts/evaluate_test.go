package alerts

import (
	"encoding/json/v2"
	"os"
	"slices"
	"testing"
)

type caseReading struct {
	SystolicMmhg  int  `json:"systolic_mmhg"`
	DiastolicMmhg int  `json:"diastolic_mmhg"`
	PulseBpm      *int `json:"pulse_bpm,omitempty"`
}

type caseTargets struct {
	SystolicUpperMmhg  int  `json:"systolic_upper_mmhg"`
	SystolicLowerMmhg  *int `json:"systolic_lower_mmhg,omitempty"`
	DiastolicUpperMmhg int  `json:"diastolic_upper_mmhg"`
	DiastolicLowerMmhg *int `json:"diastolic_lower_mmhg,omitempty"`
	PulseLowerBpm      *int `json:"pulse_lower_bpm,omitempty"`
	PulseUpperBpm      *int `json:"pulse_upper_bpm,omitempty"`
}

func loadDefaults(t *testing.T) Defaults {
	t.Helper()
	raw, err := os.ReadFile("../../../mobile/assets/clinical/default_categories.json")
	if err != nil {
		t.Fatalf("read clinical data file: %v", err)
	}
	d, err := ParseDefaults(raw)
	if err != nil {
		t.Fatal(err)
	}
	return d
}

func TestEvaluationCases(t *testing.T) {
	raw, err := os.ReadFile("testdata/evaluation_cases.json")
	if err != nil {
		t.Fatalf("read cases: %v", err)
	}
	var table struct {
		Cases []struct {
			Name     string       `json:"name"`
			Reading  caseReading  `json:"reading"`
			Targets  *caseTargets `json:"targets"`
			Findings []string     `json:"findings"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(raw, &table); err != nil {
		t.Fatalf("decode cases: %v", err)
	}
	if len(table.Cases) == 0 {
		t.Fatal("no cases")
	}
	rules := Rules(loadDefaults(t))
	for _, tc := range table.Cases {
		t.Run(tc.Name, func(t *testing.T) {
			var targets *Targets
			if tc.Targets != nil {
				targets = (*Targets)(tc.Targets)
			}
			r := Reading(tc.Reading)
			var got []string
			for _, f := range Evaluate(r, targets, rules) {
				got = append(got, f.String())
			}
			if !slices.Equal(got, tc.Findings) {
				t.Errorf("findings = %v, want %v", got, tc.Findings)
			}
		})
	}
}

func TestParseDefaultsRefusesAnIncompleteFile(t *testing.T) {
	for _, raw := range []string{`{}`, `{"categories":{"rows":[{"name":"normal"}]}}`, `not json`} {
		if _, err := ParseDefaults([]byte(raw)); err == nil {
			t.Errorf("ParseDefaults(%s) error = nil", raw)
		}
	}
}
