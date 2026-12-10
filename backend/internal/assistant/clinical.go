package assistant

import (
	_ "embed"
	"encoding/json/v2"
	"errors"
	"fmt"
	"time"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/alerts"
)

// A copy of mobile/assets/clinical/default_categories.json: Railway builds backend/ alone, and a test fails if
// the two differ.
//
//go:embed default_categories.json
var defaultCategories []byte

type InsightLimits struct {
	WindowDays          int    `json:"window_days"`
	MinSpanDays         int    `json:"min_span_days"`
	MinReadingsPerGroup int    `json:"min_readings_per_group"`
	MinDifferenceMmhg   int    `json:"min_difference_mmhg"`
	MorningHours        [2]int `json:"morning_hours"`
	EveningHours        [2]int `json:"evening_hours"`
	WeekendDays         []int  `json:"weekend_days"`
}

type PlausibilityTier struct {
	PressureMinMmhg int `json:"pressure_min_mmhg"`
	PressureMaxMmhg int `json:"pressure_max_mmhg"`
	PulseMinBpm     int `json:"pulse_min_bpm"`
	PulseMaxBpm     int `json:"pulse_max_bpm"`
}

type Clinical struct {
	Defaults    alerts.Defaults
	Categories  []string
	Insights    InsightLimits
	Reject      PlausibilityTier
	Confirm     PlausibilityTier
	MissedAfter time.Duration
}

func LoadClinical() (Clinical, error) {
	return parseClinical(defaultCategories)
}

func parseClinical(data []byte) (Clinical, error) {
	defaults, err := alerts.ParseDefaults(data)
	if err != nil {
		return Clinical{}, err
	}
	var file struct {
		Insights     InsightLimits `json:"insights"`
		Plausibility struct {
			Reject  PlausibilityTier `json:"reject"`
			Confirm PlausibilityTier `json:"confirm"`
		} `json:"plausibility"`
		Doses struct {
			MissedAfterMinutes int `json:"missed_after_minutes"`
		} `json:"doses"`
	}
	if err := json.Unmarshal(data, &file); err != nil {
		return Clinical{}, fmt.Errorf("decode clinical defaults: %w", err)
	}
	in := file.Insights
	if in.WindowDays == 0 || in.MinSpanDays == 0 || in.MinReadingsPerGroup == 0 || in.MinDifferenceMmhg == 0 ||
		in.MorningHours[1] == 0 || in.EveningHours[1] == 0 || len(in.WeekendDays) == 0 ||
		file.Plausibility.Reject.PressureMaxMmhg == 0 || file.Plausibility.Confirm.PressureMaxMmhg == 0 ||
		file.Doses.MissedAfterMinutes == 0 {
		return Clinical{}, errors.New("clinical defaults are incomplete")
	}
	categories := make([]string, len(defaults.Categories))
	for i, c := range defaults.Categories {
		categories[i] = c.Name
	}
	return Clinical{
		Defaults:    defaults,
		Categories:  categories,
		Insights:    in,
		Reject:      file.Plausibility.Reject,
		Confirm:     file.Plausibility.Confirm,
		MissedAfter: time.Duration(file.Doses.MissedAfterMinutes) * time.Minute,
	}, nil
}
