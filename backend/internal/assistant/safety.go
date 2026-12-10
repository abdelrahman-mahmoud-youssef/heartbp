package assistant

import (
	_ "embed"
	"encoding/json/v2"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/alerts"
)

//go:embed safety.json
var safetyJSON []byte

var arabicLetters = strings.NewReplacer(
	"أ", "ا", "إ", "ا", "آ", "ا", "ٱ", "ا",
	"ى", "ي", "ئ", "ي", "ؤ", "و", "ة", "ه",
	"٠", "0", "١", "1", "٢", "2", "٣", "3", "٤", "4", "٥", "5", "٦", "6", "٧", "7", "٨", "8", "٩", "9",
	"۰", "0", "۱", "1", "۲", "2", "۳", "3", "۴", "4", "۵", "5", "۶", "6", "۷", "7", "۸", "8", "۹", "9",
	"’", "'", "‘", "'",
)

// normalize folds the spellings people type into one form: no diacritics or tatweel, one alef, ya and
// taa marbuta form, Western digits, lower case and single spaces.
func normalize(text string) string {
	text = strings.Map(func(r rune) rune {
		switch {
		case r >= 0x064B && r <= 0x065F, r == 0x0670, r == 0x0640:
			return -1
		case unicode.Is(unicode.Cf, r):
			return -1
		}
		return unicode.ToLower(r)
	}, text)
	return strings.Join(strings.Fields(arabicLetters.Replace(text)), " ")
}

type phraseSet struct {
	Arabic  []string `json:"ar"`
	English []string `json:"en"`
}

type safetyFile struct {
	RedFlags         map[string]phraseSet `json:"red_flags"`
	HeadacheWithHigh struct {
		ID string `json:"id"`
		phraseSet
	} `json:"headache_with_high_reading"`
	DosePatterns phraseSet `json:"dose_patterns"`
	DoseExempt   phraseSet `json:"dose_exempt"`
}

type matcher struct {
	arabic  []string
	english []*regexp.Regexp
}

func newMatcher(p phraseSet) matcher {
	m := matcher{}
	for _, s := range p.Arabic {
		m.arabic = append(m.arabic, normalize(s))
	}
	for _, s := range p.English {
		m.english = append(m.english, regexp.MustCompile(`\b`+regexp.QuoteMeta(normalize(s))+`\b`))
	}
	return m
}

func (m matcher) matches(normalized string) bool {
	return slices.ContainsFunc(m.arabic, func(p string) bool { return strings.Contains(normalized, p) }) ||
		slices.ContainsFunc(m.english, func(r *regexp.Regexp) bool { return r.MatchString(normalized) })
}

// Safety holds the checks that run outside the model: emergency phrases before it, dose advice after it.
type Safety struct {
	redFlags     map[string]matcher
	ids          []string
	headacheID   string
	headache     matcher
	severe       alerts.SevereRange
	dosePatterns []*regexp.Regexp
	doseExempt   []*regexp.Regexp
}

var readingPair = regexp.MustCompile(`(\d{2,3})\s*(?:/|\\|علي|over|-)\s*(\d{2,3})`)

func LoadSafety(severe alerts.SevereRange) (*Safety, error) {
	var file safetyFile
	if err := json.Unmarshal(safetyJSON, &file); err != nil {
		return nil, fmt.Errorf("decode safety lists: %w", err)
	}
	s := &Safety{redFlags: map[string]matcher{}, headacheID: file.HeadacheWithHigh.ID, headache: newMatcher(file.HeadacheWithHigh.phraseSet), severe: severe}
	for id, phrases := range file.RedFlags {
		s.redFlags[id] = newMatcher(phrases)
		s.ids = append(s.ids, id)
	}
	slices.Sort(s.ids)
	for _, p := range file.DosePatterns.Arabic {
		s.dosePatterns = append(s.dosePatterns, regexp.MustCompile(p))
	}
	for _, p := range file.DosePatterns.English {
		s.dosePatterns = append(s.dosePatterns, regexp.MustCompile(`(?m)`+p))
	}
	for _, p := range append(file.DoseExempt.Arabic, file.DoseExempt.English...) {
		s.doseExempt = append(s.doseExempt, regexp.MustCompile(p))
	}
	return s, nil
}

func (s *Safety) RedFlagIDs() []string { return s.ids }

func (s *Safety) highReading(normalized string) bool {
	for _, m := range readingPair.FindAllStringSubmatch(normalized, -1) {
		systolic, _ := strconv.Atoi(m[1])
		diastolic, _ := strconv.Atoi(m[2])
		if systolic > s.severe.SystolicAboveMmhg || diastolic > s.severe.DiastolicAboveMmhg {
			return true
		}
	}
	return false
}

// RedFlags returns the red flags a message mentions. A mention counts even when negated: the app never
// talks a patient out of an emergency (heartbp-clinical-safety §4).
func (s *Safety) RedFlags(message string) []string {
	text := normalize(message)
	var found []string
	for _, id := range s.ids {
		if s.redFlags[id].matches(text) {
			found = append(found, id)
		}
	}
	if s.headache.matches(text) && s.highReading(text) {
		found = append(found, s.headacheID)
	}
	return found
}

// DoseAdvice reports whether text tells the patient to start, stop or change a medication or a dose.
// Measuring phrases are removed first: "take your reading" uses the same verb as "take your pill".
func (s *Safety) DoseAdvice(text string) bool {
	normalized := normalize(text)
	for _, r := range s.doseExempt {
		normalized = r.ReplaceAllString(normalized, " ")
	}
	return slices.ContainsFunc(s.dosePatterns, func(r *regexp.Regexp) bool { return r.MatchString(normalized) })
}
