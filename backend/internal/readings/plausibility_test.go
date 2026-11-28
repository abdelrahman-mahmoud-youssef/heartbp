package readings

import (
	"encoding/json/v2"
	"os"
	"testing"
)

func ptr(v int16) *int16 { return &v }

func TestPlausible(t *testing.T) {
	tests := []struct {
		name                               string
		systolic, diastolic                int16
		pulse                              *int16
		wantPressure, wantOrder, wantPulse bool
	}{
		{"typical reading", 128, 82, ptr(70), true, true, true},
		{"no pulse", 128, 82, nil, true, true, true},
		{"extreme but possible values pass the reject tier", 285, 15, ptr(35), true, true, true},
		{"systolic at the cuff maximum", 299, 120, nil, true, true, true},
		{"systolic above the cuff maximum", 300, 120, nil, false, true, true},
		{"diastolic of zero", 120, 0, nil, false, true, true},
		{"systolic equal to diastolic", 90, 90, nil, true, false, true},
		{"systolic below diastolic", 80, 120, nil, true, false, true},
		{"pulse of zero", 120, 80, ptr(0), true, true, false},
		{"pulse above the cap", 120, 80, ptr(300), true, true, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			pressure, order, pulse := Plausible(tc.systolic, tc.diastolic, tc.pulse)
			if pressure != tc.wantPressure || order != tc.wantOrder || pulse != tc.wantPulse {
				t.Errorf("Plausible = %v %v %v, want %v %v %v", pressure, order, pulse, tc.wantPressure, tc.wantOrder, tc.wantPulse)
			}
		})
	}
}

func TestBoundsMatchTheMobileDataFile(t *testing.T) {
	raw, err := os.ReadFile("../../../mobile/assets/clinical/default_categories.json")
	if err != nil {
		t.Fatalf("read clinical data file: %v", err)
	}
	var file struct {
		Plausibility struct {
			Reject struct {
				PressureMin int16 `json:"pressure_min_mmhg"`
				PressureMax int16 `json:"pressure_max_mmhg"`
				PulseMin    int16 `json:"pulse_min_bpm"`
				PulseMax    int16 `json:"pulse_max_bpm"`
			} `json:"reject"`
		} `json:"plausibility"`
	}
	if err := json.Unmarshal(raw, &file); err != nil {
		t.Fatalf("decode clinical data file: %v", err)
	}
	r := file.Plausibility.Reject
	if r.PressureMin != PressureMinMmhg || r.PressureMax != PressureMaxMmhg || r.PulseMin != PulseMinBpm || r.PulseMax != PulseMaxBpm {
		t.Errorf("mobile reject tier %+v differs from the Go constants", r)
	}
}
