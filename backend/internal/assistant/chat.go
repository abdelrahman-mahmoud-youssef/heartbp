package assistant

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/db/dbgen"
)

var (
	ErrUnavailable = errors.New("assistant unavailable")
	ErrDailyLimit  = errors.New("assistant daily limit reached")
	ErrCostCap     = errors.New("assistant daily cost cap reached")
)

// A day of the limits is a Cairo calendar day, the day the patients live in.
const limitZone = "Africa/Cairo"

// The cost reserved before a message: the most one message can spend, settled to the real cost after.
const reservedInputTokensPerCall = 8000

type Chat struct {
	q      *dbgen.Queries
	agent  *Agent
	safety *Safety
	cfg    config.AssistantConfig
	now    func() time.Time
	logger *slog.Logger
}

// NewChat takes a nil agent when no model is configured: red flags are still answered, the rest is unavailable.
func NewChat(pool *pgxpool.Pool, agent *Agent, safety *Safety, cfg config.AssistantConfig, now func() time.Time, logger *slog.Logger) *Chat {
	return &Chat{q: dbgen.New(pool), agent: agent, safety: safety, cfg: cfg, now: now, logger: logger}
}

func (c *Chat) day() (time.Time, error) {
	loc, err := location(limitZone)
	if err != nil {
		return time.Time{}, err
	}
	y, m, d := c.now().In(loc).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC), nil
}

type StatusView struct {
	Available      bool `json:"available"`
	Consent        bool `json:"consent"`
	DailyLimit     int  `json:"daily_limit"`
	RemainingToday int  `json:"remaining_today"`
}

func (c *Chat) consent(ctx context.Context) (bool, error) {
	at, err := c.q.AssistantConsentAt(ctx, auth.PatientID(ctx))
	if err != nil {
		return false, fmt.Errorf("load assistant consent: %w", err)
	}
	return at != nil, nil
}

func (c *Chat) Status(ctx context.Context) (StatusView, error) {
	consent, err := c.consent(ctx)
	if err != nil {
		return StatusView{}, err
	}
	day, err := c.day()
	if err != nil {
		return StatusView{}, err
	}
	used, err := c.q.AssistantMessagesOn(ctx, dbgen.AssistantMessagesOnParams{PatientID: auth.PatientID(ctx), Day: day})
	if err != nil {
		return StatusView{}, fmt.Errorf("count assistant messages: %w", err)
	}
	return StatusView{Available: c.agent != nil, Consent: consent, DailyLimit: c.cfg.DailyMessages, RemainingToday: max(0, c.cfg.DailyMessages-int(used))}, nil
}

func (c *Chat) SetConsent(ctx context.Context, on bool) error {
	var at *time.Time
	if on {
		now := c.now()
		at = &now
	}
	if err := c.q.SetAssistantConsent(ctx, dbgen.SetAssistantConsentParams{ID: auth.PatientID(ctx), AssistantConsentAt: at}); err != nil {
		return fmt.Errorf("set assistant consent: %w", err)
	}
	return nil
}

func (c *Chat) microUSD(u Usage) int64 {
	return int64(float64(u.InputTokens)*c.cfg.InputUSDPerMTok + float64(u.OutputTokens)*c.cfg.OutputUSDPerMTok)
}

func (c *Chat) reservation() int64 {
	calls := c.cfg.MaxToolSteps + 1
	return c.microUSD(Usage{InputTokens: calls * reservedInputTokensPerCall, OutputTokens: calls * c.cfg.MaxTokens})
}

// Admission is what a message holds while the model answers: its count and its reserved cost.
type Admission struct {
	day      time.Time
	reserved int64
	consent  bool
}

// Admit checks, in order: a model is configured, the patient's daily limit, the global daily cost cap.
func (c *Chat) Admit(ctx context.Context) (Admission, error) {
	if c.agent == nil {
		return Admission{}, ErrUnavailable
	}
	consent, err := c.consent(ctx)
	if err != nil {
		return Admission{}, err
	}
	day, err := c.day()
	if err != nil {
		return Admission{}, err
	}
	patientID := auth.PatientID(ctx)
	if _, err := c.q.CountAssistantMessage(ctx, dbgen.CountAssistantMessageParams{PatientID: patientID, Day: day, MaxMessages: int64(c.cfg.DailyMessages)}); errors.Is(err, pgx.ErrNoRows) {
		return Admission{}, ErrDailyLimit
	} else if err != nil {
		return Admission{}, fmt.Errorf("count assistant message: %w", err)
	}
	reserved := c.reservation()
	capMicro := int64(c.cfg.DailyCostCapUSD * 1_000_000)
	_, err = c.q.ReserveAssistantSpend(ctx, dbgen.ReserveAssistantSpendParams{Day: day, Amount: reserved, CapMicroUsd: capMicro})
	if reserved > capMicro || errors.Is(err, pgx.ErrNoRows) {
		c.uncount(ctx, day)
		if err == nil {
			c.settle(ctx, Admission{day: day, reserved: reserved}, Usage{})
		}
		return Admission{}, ErrCostCap
	}
	if err != nil {
		c.uncount(ctx, day)
		return Admission{}, fmt.Errorf("reserve assistant spend: %w", err)
	}
	return Admission{day: day, reserved: reserved, consent: consent}, nil
}

func (c *Chat) uncount(ctx context.Context, day time.Time) {
	if err := c.q.UncountAssistantMessage(context.WithoutCancel(ctx), dbgen.UncountAssistantMessageParams{PatientID: auth.PatientID(ctx), Day: day}); err != nil {
		c.logger.ErrorContext(ctx, "assistant uncount failed")
	}
}

func (c *Chat) settle(ctx context.Context, a Admission, used Usage) {
	if err := c.q.SettleAssistantSpend(context.WithoutCancel(ctx), dbgen.SettleAssistantSpendParams{Day: a.day, Delta: c.microUSD(used) - a.reserved}); err != nil {
		c.logger.ErrorContext(ctx, "assistant settle failed")
	}
}

func outcomeCode(o Outcome) string {
	switch {
	case o.Err == nil && o.Filtered:
		return "filtered"
	case o.Err == nil:
		return "answered"
	case errors.Is(o.Err, context.DeadlineExceeded):
		return "timeout"
	case errors.Is(o.Err, context.Canceled):
		return "canceled"
	}
	return "provider_error"
}

// Answer runs an admitted message and settles its cost. A failed answer does not count against the patient.
func (c *Chat) Answer(ctx context.Context, a Admission, history []Turn, message, language string, emit func(Event)) {
	started := c.now()
	o := c.agent.Reply(ctx, history, message, language, a.consent, emit)
	c.settle(ctx, a, o.Usage)
	code := outcomeCode(o)
	if o.Err != nil {
		c.uncount(ctx, a.day)
		emit(Event{Type: "error", Code: "assistant_failed"})
	}
	c.logger.InfoContext(ctx, "assistant message", "outcome", code, "consent", a.consent, "model_calls", o.ModelCalls,
		"tool_calls", o.ToolCalls, "input_tokens", o.Usage.InputTokens, "output_tokens", o.Usage.OutputTokens,
		"duration_ms", c.now().Sub(started).Milliseconds())
}
