package assistant

import (
	"cmp"
	"slices"
	"time"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/alerts"
)

type Status struct {
	Kind     string   `json:"kind"`
	Measures []string `json:"measures,omitempty"`
	Category string   `json:"category,omitempty"`
}

// StatusOf is what one reading shows: the severe range first, then the target result, then the guideline
// category; the same order as statusOf in mobile/src/features/readings/domain/evaluate-reading.ts.
func StatusOf(findings []alerts.Finding) Status {
	var above, below []string
	category := ""
	for _, f := range findings {
		switch f.Kind {
		case alerts.KindSevereRange:
			return Status{Kind: "severe"}
		case alerts.KindAboveTarget:
			above = append(above, f.Detail)
		case alerts.KindBelowTarget:
			below = append(below, f.Detail)
		case alerts.KindGuidelineCategory:
			category = f.Detail
		}
	}
	switch {
	case len(above) > 0:
		return Status{Kind: "above", Measures: above}
	case len(below) > 0:
		return Status{Kind: "below", Measures: below}
	case category != "":
		return Status{Kind: "category", Category: category}
	}
	return Status{Kind: "within"}
}

func (s Status) group() string {
	if s.Kind == "category" {
		return "category:" + s.Category
	}
	return s.Kind
}

type StatusReading struct {
	Reading
	Status Status
}

type ResultCount struct {
	Group string `json:"group"`
	Count int    `json:"count"`
}

type Summary struct {
	From            string
	To              string
	Readings        []StatusReading
	Average         *Average
	AveragePulseBpm *int
	Highest         *StatusReading
	Lowest          *StatusReading
	Results         []ResultCount
}

func addDays(date string, days int) string {
	t, _ := time.Parse(time.DateOnly, date)
	return t.AddDate(0, 0, days).Format(time.DateOnly)
}

func higher(a, b StatusReading) int {
	return cmp.Or(cmp.Compare(a.SystolicMmhg, b.SystolicMmhg), cmp.Compare(a.DiastolicMmhg, b.DiastolicMmhg))
}

// Summarize mirrors summarizeReport in mobile/src/features/history/domain/report.ts: readings by local date
// over the period ending today, the average of daily averages, and the results in the report's order.
func Summarize(readings []StatusReading, today string, days int, categories []string) Summary {
	from := addDays(today, 1-days)
	var inPeriod []StatusReading
	for _, r := range readings {
		if date := r.MeasuredAt.Format(time.DateOnly); date >= from && date <= today {
			inPeriod = append(inPeriod, r)
		}
	}
	slices.SortStableFunc(inPeriod, func(a, b StatusReading) int { return b.MeasuredAt.Compare(a.MeasuredAt) })

	summary := Summary{From: from, To: today, Readings: inPeriod, Average: periodAverage(inPeriod), Results: []ResultCount{}}
	var pulseTotal, pulses int
	counts := map[string]int{}
	for i, r := range inPeriod {
		if r.PulseBpm != nil {
			pulseTotal += *r.PulseBpm
			pulses++
		}
		counts[r.Status.group()]++
		if summary.Highest == nil || higher(r, *summary.Highest) > 0 {
			summary.Highest = &inPeriod[i]
		}
		if summary.Lowest == nil || higher(r, *summary.Lowest) < 0 {
			summary.Lowest = &inPeriod[i]
		}
	}
	if pulses > 0 {
		v := roundMeasure(float64(pulseTotal) / float64(pulses))
		summary.AveragePulseBpm = &v
	}
	order := []string{"severe", "above", "below", "within"}
	for _, c := range categories {
		order = append(order, "category:"+c)
	}
	for _, group := range order {
		if n := counts[group]; n > 0 {
			summary.Results = append(summary.Results, ResultCount{Group: group, Count: n})
		}
	}
	return summary
}

// Each day is averaged and rounded first, then the days are weighted by their reading counts.
func periodAverage(readings []StatusReading) *Average {
	byDate := map[string][]Reading{}
	var dates []string
	for _, r := range readings {
		date := r.MeasuredAt.Format(time.DateOnly)
		if _, seen := byDate[date]; !seen {
			dates = append(dates, date)
		}
		byDate[date] = append(byDate[date], r.Reading)
	}
	if len(dates) == 0 {
		return nil
	}
	var systolic, diastolic float64
	count := 0
	for _, date := range dates {
		a := average(byDate[date])
		systolic += float64(a.SystolicMmhg * a.Count)
		diastolic += float64(a.DiastolicMmhg * a.Count)
		count += a.Count
	}
	return &Average{SystolicMmhg: roundMeasure(systolic / float64(count)), DiastolicMmhg: roundMeasure(diastolic / float64(count)), Count: count}
}
