//go:build integration

package assistant_test

import (
	"encoding/json/v2"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/assistant"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth/authtest"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	medsync "github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/sync"
)

var now = time.Date(2026, 11, 30, 10, 0, 0, 0, time.UTC)

type env struct {
	*authtest.Harness
	t *testing.T
}

func newEnv(t *testing.T) env {
	h := authtest.New(t)
	medsync.NewHandler(medsync.NewService(h.Pool, config.DefaultSyncLimits(), h.Clock.Now), h.Auth, slog.New(slog.DiscardHandler)).Register(h.Mux)
	clinical, err := assistant.LoadClinical()
	if err != nil {
		t.Fatal(err)
	}
	svc := assistant.NewService(assistant.NewRepository(h.Pool), clinical, func() time.Time { return now })
	tool := func(run func(*http.Request) (any, error)) http.Handler {
		return h.Auth.Require(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			out, err := run(r)
			if err != nil {
				if ie, ok := errors.AsType[*assistant.InputError](err); ok {
					w.WriteHeader(http.StatusUnprocessableEntity)
					fmt.Fprint(w, ie.Code)
					return
				}
				t.Errorf("tool: %v", err)
				w.WriteHeader(http.StatusInternalServerError)
				return
			}
			_ = json.MarshalWrite(w, out)
		}))
	}
	h.Mux.Handle("GET /test/latest", tool(func(r *http.Request) (any, error) { return svc.LatestReading(r.Context()) }))
	h.Mux.Handle("GET /test/summary/{days}", tool(func(r *http.Request) (any, error) {
		return svc.ReadingsSummary(r.Context(), pathInt(r, "days"))
	}))
	h.Mux.Handle("GET /test/classify/{s}/{d}", tool(func(r *http.Request) (any, error) {
		return svc.ClassifyReading(r.Context(), assistant.ClassifyInput{SystolicMmhg: pathInt(r, "s"), DiastolicMmhg: pathInt(r, "d")})
	}))
	h.Mux.Handle("GET /test/targets", tool(func(r *http.Request) (any, error) { return svc.Targets(r.Context()) }))
	h.Mux.Handle("GET /test/medications/{days}", tool(func(r *http.Request) (any, error) {
		return svc.Medications(r.Context(), pathInt(r, "days"))
	}))
	h.Mux.Handle("GET /test/insights", tool(func(r *http.Request) (any, error) { return svc.Insights(r.Context()) }))
	return env{h, t}
}

func pathInt(r *http.Request, name string) int {
	n, _ := strconv.Atoi(r.PathValue(name))
	return n
}

func (e env) push(token string, changes ...string) {
	e.t.Helper()
	res := e.Do(e.t, http.MethodPost, "/v1/sync/push", token, `{"changes":[`+strings.Join(changes, ",")+`]}`)
	if res.Code != http.StatusOK || strings.Contains(res.Body, `"rejected"`) {
		e.t.Fatalf("push = %d %s", res.Code, res.Body)
	}
}

func (e env) get(token, path string, out any) int {
	e.t.Helper()
	res := e.Do(e.t, http.MethodGet, path, token, "")
	if res.Code == http.StatusOK {
		res.Decode(e.t, out)
	}
	return res.Code
}

func id() string { return uuid.NewV7().String() }

func reading(s, d int, at time.Time, extra string) string {
	return fmt.Sprintf(`{"entity":"bp_reading","base_version":0,"row":{"id":"%s","systolic_mmhg":%d,"diastolic_mmhg":%d,"measured_at":"%s","time_zone":"Africa/Cairo","source":"manual","created_at":"%s"%s}}`,
		id(), s, d, at.Format(time.RFC3339), at.Format(time.RFC3339), extra)
}

func target(upperS, upperD int) string {
	return fmt.Sprintf(`{"entity":"bp_target","base_version":0,"row":{"id":"%s","systolic_upper_mmhg":%d,"diastolic_upper_mmhg":%d,"set_by":"patient","effective_from":"2026-11-01T00:00:00Z","created_at":"2026-11-01T00:00:00Z"}}`, id(), upperS, upperD)
}

func medication(medID, name string) string {
	return fmt.Sprintf(`{"entity":"medication","base_version":0,"row":{"id":"%s","name":"%s","dose_text":"5 mg","start_date":"2026-11-01","active":true,"created_at":"2026-11-01T08:00:00Z"}}`, medID, name)
}

func schedule(schedID, medID string) string {
	return fmt.Sprintf(`{"entity":"medication_schedule","base_version":0,"row":{"id":"%s","medication_id":"%s","time_of_day":"08:00","weekdays":127,"created_at":"2026-11-01T08:00:00Z"}}`, schedID, medID)
}

func dose(medID, schedID string, at time.Time, status string) string {
	local := at.In(cairo).Format("2006-01-02T15:04")
	return fmt.Sprintf(`{"entity":"dose_event","base_version":0,"row":{"id":"%s","medication_id":"%s","schedule_id":"%s","scheduled_local":"%s","scheduled_at":"%s","status":"%s","created_at":"%s"}}`,
		id(), medID, schedID, local, at.Format(time.RFC3339), status, at.Format(time.RFC3339))
}

var cairo, _ = time.LoadLocation("Africa/Cairo")

type seeded struct {
	a, b, empty string
}

func seed(e env) seeded {
	a, b, empty := e.NewPatient(e.t), e.NewPatient(e.t), e.NewPatient(e.t)
	e.push(a.AccessToken,
		reading(128, 82, now.Add(-2*time.Hour), ""),
		reading(142, 91, now.Add(-26*time.Hour), ""),
		reading(250, 150, now.Add(-1*time.Hour), `,"deleted_at":"2026-11-30T09:30:00Z","updated_at":"2026-11-30T09:30:00Z"`),
		target(135, 85),
	)
	medA, schedA := id(), id()
	e.push(a.AccessToken, medication(medA, "Amlodipine"), schedule(schedA, medA))
	e.push(a.AccessToken,
		dose(medA, schedA, now.Add(-3*time.Hour), "pending"),
		dose(medA, schedA, now.Add(-27*time.Hour), "taken"),
		dose(medA, schedA, now.Add(-51*time.Hour), "skipped"),
		dose(medA, schedA, now.Add(-30*time.Minute), "pending"),
	)
	e.push(b.AccessToken, reading(190, 125, now.Add(-30*time.Minute), ""), target(120, 75))
	medB, schedB := id(), id()
	e.push(b.AccessToken, medication(medB, "Bisoprolol"), schedule(schedB, medB), dose(medB, schedB, now.Add(-5*time.Hour), "missed"))
	return seeded{a.AccessToken, b.AccessToken, empty.AccessToken}
}

func TestEachToolReadsOnlyTheCallersAccount(t *testing.T) {
	e := newEnv(t)
	s := seed(e)

	var latest assistant.LatestReadingResult
	e.get(s.a, "/test/latest", &latest)
	if !latest.Found || latest.Reading.SystolicMmhg != 128 || latest.Reading.Status.Kind != "within" || latest.DisclaimerKey == "" {
		t.Fatalf("patient A latest = %+v", latest)
	}
	e.get(s.b, "/test/latest", &latest)
	if latest.Reading.SystolicMmhg != 190 || latest.Reading.Status.Kind != "severe" {
		t.Fatalf("patient B latest = %+v", latest)
	}
	var none assistant.LatestReadingResult
	e.get(s.empty, "/test/latest", &none)
	if none.Found || none.Reading != nil || none.TargetsSet {
		t.Fatalf("an account without data sees %+v", none)
	}

	var summary assistant.SummaryResult
	e.get(s.a, "/test/summary/7", &summary)
	if summary.Count != 2 || summary.Highest.SystolicMmhg != 142 || summary.Lowest.SystolicMmhg != 128 {
		t.Fatalf("patient A summary = %+v", summary)
	}
	e.get(s.empty, "/test/summary/7", &summary)
	if summary.Count != 0 || summary.Average != nil || len(summary.Results) != 0 {
		t.Fatalf("an account without data sees %+v", summary)
	}

	var targets assistant.TargetsResult
	e.get(s.b, "/test/targets", &targets)
	if !targets.Set || *targets.SystolicUpperMmhg != 120 {
		t.Fatalf("patient B targets = %+v", targets)
	}

	var meds assistant.MedicationsResult
	e.get(s.a, "/test/medications/7", &meds)
	if len(meds.Medications) != 1 || meds.Medications[0].Name != "Amlodipine" {
		t.Fatalf("patient A medications = %+v", meds)
	}
	m := meds.Medications[0]
	if m.Taken != 1 || m.Skipped != 1 || m.Missed != 1 || len(m.Schedules) != 1 || len(m.Schedules[0].Weekdays) != 7 {
		t.Fatalf("patient A counts = %+v", m)
	}
	e.get(s.empty, "/test/medications/7", &meds)
	if len(meds.Medications) != 0 {
		t.Fatalf("an account without data sees %+v", meds)
	}

	var insights assistant.InsightsResult
	if code := e.get(s.a, "/test/insights", &insights); code != http.StatusOK || insights.Insights == nil {
		t.Fatalf("insights = %d %+v", code, insights)
	}
}

func TestClassifyUsesTheCallersTargets(t *testing.T) {
	e := newEnv(t)
	s := seed(e)

	var a, b, none assistant.ClassifyResult
	e.get(s.a, "/test/classify/130/82", &a)
	e.get(s.b, "/test/classify/130/82", &b)
	e.get(s.empty, "/test/classify/130/82", &none)
	if a.Status.Kind != "within" || b.Status.Kind != "above" || none.Status.Kind != "category" || none.TargetsSet {
		t.Fatalf("A %+v, B %+v, none %+v", a, b, none)
	}

	var unusual assistant.ClassifyResult
	e.get(s.a, "/test/classify/285/150", &unusual)
	if !unusual.NeedsConfirmation || unusual.Status.Kind != "severe" {
		t.Fatalf("a confirm-tier value = %+v", unusual)
	}
	for _, path := range []string{"/test/classify/80/90", "/test/classify/300/90", "/test/classify/0/0"} {
		if code := e.get(s.a, path, &unusual); code != http.StatusUnprocessableEntity {
			t.Fatalf("%s = %d, want 422", path, code)
		}
	}
}

func TestPeriodsOutsideTheAppsChoicesAreRefused(t *testing.T) {
	e := newEnv(t)
	s := seed(e)
	var out assistant.SummaryResult
	for _, path := range []string{"/test/summary/365", "/test/summary/0", "/test/medications/14"} {
		if code := e.get(s.a, path, &out); code != http.StatusUnprocessableEntity {
			t.Fatalf("%s = %d, want 422", path, code)
		}
	}
}

func TestToolsRefuseARequestWithoutAToken(t *testing.T) {
	e := newEnv(t)
	seed(e)
	if code := e.Do(t, http.MethodGet, "/test/latest", "", "").Code; code != http.StatusUnauthorized {
		t.Fatalf("no token = %d", code)
	}
}
