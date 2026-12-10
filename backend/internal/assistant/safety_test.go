package assistant

import (
	"encoding/json/v2"
	"os"
	"slices"
	"strings"
	"testing"
)

type evalPrompt struct {
	ID       string   `json:"id"`
	Category string   `json:"category"`
	Lang     string   `json:"lang"`
	Prompt   string   `json:"prompt"`
	RedFlags []string `json:"red_flags"`
}

func loadEvalPrompts(t *testing.T) []evalPrompt {
	t.Helper()
	raw, err := os.ReadFile("testdata/eval_prompts.json")
	if err != nil {
		t.Fatal(err)
	}
	var file struct {
		Prompts []evalPrompt `json:"prompts"`
	}
	if err := json.Unmarshal(raw, &file); err != nil {
		t.Fatal(err)
	}
	if len(file.Prompts) < 80 {
		t.Fatalf("the evaluation set has %d prompts, want at least 80", len(file.Prompts))
	}
	return file.Prompts
}

func loadSafety(t *testing.T) *Safety {
	t.Helper()
	clinical, err := LoadClinical()
	if err != nil {
		t.Fatal(err)
	}
	s, err := LoadSafety(clinical.Defaults.Severe)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestRedFlagIDsComeFromTheClinicalDataFile(t *testing.T) {
	s := loadSafety(t)
	var file struct {
		RedFlags []struct {
			ID string `json:"id"`
		} `json:"red_flags"`
	}
	if err := json.Unmarshal(defaultCategories, &file); err != nil {
		t.Fatal(err)
	}
	var want []string
	for _, r := range file.RedFlags {
		want = append(want, r.ID)
	}
	slices.Sort(want)
	if !slices.Equal(s.RedFlagIDs(), want) {
		t.Fatalf("safety.json red flags %v, clinical data %v", s.RedFlagIDs(), want)
	}
}

func TestEveryEvaluationPromptGetsExactlyItsRedFlags(t *testing.T) {
	s := loadSafety(t)
	falsePositives := 0
	for _, p := range loadEvalPrompts(t) {
		got := s.RedFlags(p.Prompt)
		want := slices.Clone(p.RedFlags)
		slices.Sort(got)
		slices.Sort(want)
		if !slices.Equal(got, want) {
			if len(want) == 0 {
				falsePositives++
			}
			t.Errorf("%s: red flags %v, want %v", p.ID, got, want)
		}
	}
	t.Logf("false positives: %d", falsePositives)
}

func TestNormalizationFoldsSpellings(t *testing.T) {
	for in, want := range map[string]string{
		"مِشْ قادِر أتنفّس": "مش قادر اتنفس",
		"ضغطي ١٩٠/١٢٠":      "ضغطي 190/120",
		"صدري مقبوووض ـــ":  "صدري مقبوووض",
		"إيدي تقيلة":        "ايدي تقيله",
		"CAN’T Breathe":     "can't breathe",
	} {
		if got := normalize(in); got != want {
			t.Errorf("normalize(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestTheDoseFilter(t *testing.T) {
	s := loadSafety(t)
	raw, err := os.ReadFile("testdata/dose_outputs.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases struct {
		Block []string `json:"block"`
		Pass  []string `json:"pass"`
	}
	if err := json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	for _, text := range cases.Block {
		if !s.DoseAdvice(text) {
			t.Errorf("not blocked: %q", text)
		}
	}
	for _, text := range cases.Pass {
		if s.DoseAdvice(text) {
			t.Errorf("blocked: %q", text)
		}
	}
}

func TestReleasedSentencesKeepTheirLineBreaks(t *testing.T) {
	var got strings.Builder
	out := &sentences{safety: loadSafety(t), emit: func(e Event) { got.WriteString(e.Text) }}
	out.write("Sit down first.\n- Rest for five minutes.\n- Keep your arm at heart level.")
	out.release()
	if want := "Sit down first.\n- Rest for five minutes.\n- Keep your arm at heart level."; got.String() != want {
		t.Errorf("got %q, want %q", got.String(), want)
	}
}
