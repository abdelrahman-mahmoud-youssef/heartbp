package alerts

import (
	"encoding/json/v2"
	"fmt"
	"slices"
)

type Reading struct {
	SystolicMmhg  int
	DiastolicMmhg int
	PulseBpm      *int
}

// Targets are the limits the patient's doctor gave; a nil lower limit means none.
type Targets struct {
	SystolicUpperMmhg  int
	SystolicLowerMmhg  *int
	DiastolicUpperMmhg int
	DiastolicLowerMmhg *int
	PulseLowerBpm      *int
	PulseUpperBpm      *int
}

const (
	KindWithinTarget      = "withinTarget"
	KindAboveTarget       = "aboveTarget"
	KindBelowTarget       = "belowTarget"
	KindSevereRange       = "severeRange"
	KindGuidelineCategory = "guidelineCategory"

	MeasureSystolic  = "systolic"
	MeasureDiastolic = "diastolic"
	MeasurePulse     = "pulse"
)

// Finding is one of the findings in heartbp-clinical-safety §2; Detail is the measure or the category name.
type Finding struct {
	Kind   string
	Detail string
}

func (f Finding) String() string {
	if f.Detail == "" {
		return f.Kind
	}
	return f.Kind + ":" + f.Detail
}

// Defaults is the default set from the clinical data file. Its numbers are data, never literals in code.
type Defaults struct {
	Categories []Category
	Severe     SevereRange
}

type Category struct {
	Name                 string `json:"name"`
	SystolicAboveMmhg    *int   `json:"systolic_above_mmhg,omitempty"`
	DiastolicAboveMmhg   *int   `json:"diastolic_above_mmhg,omitempty"`
	SystolicAtLeastMmhg  *int   `json:"systolic_at_least_mmhg,omitempty"`
	DiastolicAtLeastMmhg *int   `json:"diastolic_at_least_mmhg,omitempty"`
}

type SevereRange struct {
	SystolicAboveMmhg  int `json:"systolic_above_mmhg"`
	DiastolicAboveMmhg int `json:"diastolic_above_mmhg"`
}

func ParseDefaults(data []byte) (Defaults, error) {
	var file struct {
		Categories struct {
			Rows []Category `json:"rows"`
		} `json:"categories"`
		Severe SevereRange `json:"severe_range"`
	}
	if err := json.Unmarshal(data, &file); err != nil {
		return Defaults{}, fmt.Errorf("decode clinical defaults: %w", err)
	}
	if len(file.Categories.Rows) == 0 || file.Severe.SystolicAboveMmhg == 0 || file.Severe.DiastolicAboveMmhg == 0 {
		return Defaults{}, fmt.Errorf("clinical defaults are incomplete")
	}
	return Defaults{Categories: file.Categories.Rows, Severe: file.Severe}, nil
}

// Rule is one independent evaluation rule (Strategy): the per-measure target checks, the severe range and
// the guideline category each decide on their own.
type Rule interface {
	Evaluate(r Reading, t *Targets) (Finding, bool)
}

func Rules(d Defaults) []Rule {
	return []Rule{
		severeRangeRule{d.Severe},
		targetRule{MeasureSystolic, func(r Reading) *int { return &r.SystolicMmhg }, func(t Targets) (*int, *int) {
			return t.SystolicLowerMmhg, &t.SystolicUpperMmhg
		}},
		targetRule{MeasureDiastolic, func(r Reading) *int { return &r.DiastolicMmhg }, func(t Targets) (*int, *int) {
			return t.DiastolicLowerMmhg, &t.DiastolicUpperMmhg
		}},
		targetRule{MeasurePulse, func(r Reading) *int { return r.PulseBpm }, func(t Targets) (*int, *int) {
			return t.PulseLowerBpm, t.PulseUpperBpm
		}},
		guidelineCategoryRule{d.Categories},
	}
}

// Evaluate returns the findings sorted by their string form, the order the shared case table uses.
func Evaluate(r Reading, t *Targets, rules []Rule) []Finding {
	var findings []Finding
	offTarget := false
	for _, rule := range rules {
		if f, ok := rule.Evaluate(r, t); ok {
			findings = append(findings, f)
			offTarget = offTarget || f.Kind == KindAboveTarget || f.Kind == KindBelowTarget
		}
	}
	if t != nil && !offTarget {
		findings = append(findings, Finding{Kind: KindWithinTarget})
	}
	slices.SortFunc(findings, func(a, b Finding) int {
		switch {
		case a.String() < b.String():
			return -1
		case a.String() > b.String():
			return 1
		}
		return 0
	})
	return findings
}

type severeRangeRule struct{ s SevereRange }

// Applies whether or not targets exist (heartbp-clinical-safety §2).
func (rule severeRangeRule) Evaluate(r Reading, _ *Targets) (Finding, bool) {
	return Finding{Kind: KindSevereRange}, r.SystolicMmhg > rule.s.SystolicAboveMmhg || r.DiastolicMmhg > rule.s.DiastolicAboveMmhg
}

type targetRule struct {
	measure string
	value   func(Reading) *int
	limits  func(Targets) (lower, upper *int)
}

// A value equal to a limit is within target.
func (rule targetRule) Evaluate(r Reading, t *Targets) (Finding, bool) {
	v := rule.value(r)
	if t == nil || v == nil {
		return Finding{}, false
	}
	lower, upper := rule.limits(*t)
	switch {
	case upper != nil && *v > *upper:
		return Finding{Kind: KindAboveTarget, Detail: rule.measure}, true
	case lower != nil && *v < *lower:
		return Finding{Kind: KindBelowTarget, Detail: rule.measure}, true
	}
	return Finding{}, false
}

type guidelineCategoryRule struct{ rows []Category }

// Only while no targets are set. Rows run from the highest category down, and a row matches on systolic or
// diastolic, which is how the source table's "and/or" columns read.
func (rule guidelineCategoryRule) Evaluate(r Reading, t *Targets) (Finding, bool) {
	if t != nil {
		return Finding{}, false
	}
	for _, c := range rule.rows {
		if c.matches(r) {
			return Finding{Kind: KindGuidelineCategory, Detail: c.Name}, true
		}
	}
	return Finding{}, false
}

func (c Category) matches(r Reading) bool {
	bounded := c.SystolicAboveMmhg != nil || c.DiastolicAboveMmhg != nil || c.SystolicAtLeastMmhg != nil || c.DiastolicAtLeastMmhg != nil
	return !bounded ||
		(c.SystolicAboveMmhg != nil && r.SystolicMmhg > *c.SystolicAboveMmhg) ||
		(c.DiastolicAboveMmhg != nil && r.DiastolicMmhg > *c.DiastolicAboveMmhg) ||
		(c.SystolicAtLeastMmhg != nil && r.SystolicMmhg >= *c.SystolicAtLeastMmhg) ||
		(c.DiastolicAtLeastMmhg != nil && r.DiastolicMmhg >= *c.DiastolicAtLeastMmhg)
}
