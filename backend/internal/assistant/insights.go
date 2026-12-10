package assistant

import (
	"math"
	"slices"
	"strings"
	"time"
)

// Reading is one reading with MeasuredAt in the zone it was taken in, so hours and weekdays are local.
type Reading struct {
	SystolicMmhg  int
	DiastolicMmhg int
	PulseBpm      *int
	MeasuredAt    time.Time
}

type Dose struct {
	ScheduledLocal string
	Status         string
}

type Average struct {
	SystolicMmhg  int `json:"systolic_mmhg"`
	DiastolicMmhg int `json:"diastolic_mmhg"`
	Count         int `json:"count"`
}

type Insight struct {
	Kind        string   `json:"kind"`
	Higher      string   `json:"higher,omitempty"`
	Direction   string   `json:"direction,omitempty"`
	Morning     *Average `json:"morning,omitempty"`
	Evening     *Average `json:"evening,omitempty"`
	Weekend     *Average `json:"weekend,omitempty"`
	Weekdays    *Average `json:"weekdays,omitempty"`
	AfterMissed *Average `json:"after_missed,omitempty"`
	AfterTaken  *Average `json:"after_taken,omitempty"`
	Earlier     *Average `json:"earlier,omitempty"`
	Later       *Average `json:"later,omitempty"`
}

const day = 24 * time.Hour

// roundMeasure rounds half away from zero, the one rounding rule for mmHg and bpm (heartbp-clinical-safety §6).
func roundMeasure(v float64) int {
	return int(math.Round(v))
}

func average(readings []Reading) Average {
	var systolic, diastolic float64
	for _, r := range readings {
		systolic += float64(r.SystolicMmhg)
		diastolic += float64(r.DiastolicMmhg)
	}
	n := float64(len(readings))
	return Average{SystolicMmhg: roundMeasure(systolic / n), DiastolicMmhg: roundMeasure(diastolic / n), Count: len(readings)}
}

type comparison struct {
	first, second Average
	difference    int
}

// Groups are compared on the top number; both groups must be large enough first.
func compare(a, b []Reading, limits InsightLimits) (comparison, bool) {
	if len(a) < limits.MinReadingsPerGroup || len(b) < limits.MinReadingsPerGroup {
		return comparison{}, false
	}
	first, second := average(a), average(b)
	difference := first.SystolicMmhg - second.SystolicMmhg
	if abs(difference) < limits.MinDifferenceMmhg {
		return comparison{}, false
	}
	return comparison{first: first, second: second, difference: difference}, true
}

func abs(v int) int {
	if v < 0 {
		return -v
	}
	return v
}

func filter(readings []Reading, keep func(Reading) bool) []Reading {
	var out []Reading
	for _, r := range readings {
		if keep(r) {
			out = append(out, r)
		}
	}
	return out
}

func inHours(r Reading, hours [2]int) bool {
	h := r.MeasuredAt.Hour()
	return h >= hours[0] && h < hours[1]
}

func higherOf(c comparison, first, second string) string {
	if c.difference > 0 {
		return first
	}
	return second
}

func timeOfDay(readings []Reading, limits InsightLimits) (Insight, bool) {
	c, ok := compare(
		filter(readings, func(r Reading) bool { return inHours(r, limits.MorningHours) }),
		filter(readings, func(r Reading) bool { return inHours(r, limits.EveningHours) }),
		limits,
	)
	if !ok {
		return Insight{}, false
	}
	return Insight{Kind: "timeOfDay", Higher: higherOf(c, "morning", "evening"), Morning: &c.first, Evening: &c.second}, true
}

func weekend(readings []Reading, limits InsightLimits) (Insight, bool) {
	isWeekend := func(r Reading) bool { return slices.Contains(limits.WeekendDays, int(r.MeasuredAt.Weekday())) }
	c, ok := compare(
		filter(readings, isWeekend),
		filter(readings, func(r Reading) bool { return !isWeekend(r) }),
		limits,
	)
	if !ok {
		return Insight{}, false
	}
	return Insight{Kind: "weekend", Higher: higherOf(c, "weekend", "weekdays"), Weekend: &c.first, Weekdays: &c.second}, true
}

func previousDate(t time.Time) string {
	y, m, d := t.Date()
	return time.Date(y, m, d-1, 12, 0, 0, 0, time.UTC).Format(time.DateOnly)
}

// Shown only when readings were higher after a missed dose: the reverse could read as a reason to skip one.
func afterMissedDose(readings []Reading, doses []Dose, limits InsightLimits) (Insight, bool) {
	byDay := map[string][]string{}
	for _, d := range doses {
		date, _, _ := strings.Cut(d.ScheduledLocal, "T")
		byDay[date] = append(byDay[date], d.Status)
	}
	missed := func(r Reading) bool { return slices.Contains(byDay[previousDate(r.MeasuredAt)], "missed") }
	allTaken := func(r Reading) bool {
		statuses, ok := byDay[previousDate(r.MeasuredAt)]
		return ok && !slices.ContainsFunc(statuses, func(s string) bool { return s != "taken" })
	}
	c, ok := compare(filter(readings, missed), filter(readings, allTaken), limits)
	if !ok || c.difference < 0 {
		return Insight{}, false
	}
	return Insight{Kind: "afterMissedDose", AfterMissed: &c.first, AfterTaken: &c.second}, true
}

func trend(readings []Reading, from time.Time, limits InsightLimits) (Insight, bool) {
	middle := from.Add(time.Duration(limits.WindowDays) * day / 2)
	c, ok := compare(
		filter(readings, func(r Reading) bool { return !r.MeasuredAt.Before(middle) }),
		filter(readings, func(r Reading) bool { return r.MeasuredAt.Before(middle) }),
		limits,
	)
	if !ok {
		return Insight{}, false
	}
	direction := "down"
	if c.difference > 0 {
		direction = "up"
	}
	return Insight{Kind: "trend", Direction: direction, Earlier: &c.second, Later: &c.first}, true
}

// ReadingInsights mirrors mobile/src/features/insights/domain/insights.ts; testdata/parity_cases.json holds
// the vectors both test suites run.
func ReadingInsights(readings []Reading, doses []Dose, now time.Time, limits InsightLimits) []Insight {
	from := now.Add(-time.Duration(limits.WindowDays) * day)
	recent := filter(readings, func(r Reading) bool { return !r.MeasuredAt.Before(from) && !r.MeasuredAt.After(now) })
	if len(recent) == 0 {
		return []Insight{}
	}
	earliest, latest := recent[0].MeasuredAt, recent[0].MeasuredAt
	for _, r := range recent {
		if r.MeasuredAt.Before(earliest) {
			earliest = r.MeasuredAt
		}
		if r.MeasuredAt.After(latest) {
			latest = r.MeasuredAt
		}
	}
	if float64(latest.Sub(earliest))/float64(day) < float64(limits.MinSpanDays) {
		return []Insight{}
	}
	insights := []Insight{}
	for _, found := range []func() (Insight, bool){
		func() (Insight, bool) { return trend(recent, from, limits) },
		func() (Insight, bool) { return timeOfDay(recent, limits) },
		func() (Insight, bool) { return weekend(recent, limits) },
		func() (Insight, bool) { return afterMissedDose(recent, doses, limits) },
	} {
		if insight, ok := found(); ok {
			insights = append(insights, insight)
		}
	}
	return insights
}
