package assistant

import (
	"context"
	_ "embed"
	"encoding/json/v2"
	"errors"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

//go:embed system_prompt.md
var systemPrompt string

const (
	RoleUser      = "user"
	RoleAssistant = "assistant"
)

type ToolCall struct {
	ID    string
	Name  string
	Input []byte
}

type ToolResult struct {
	CallID  string
	Content string
	IsError bool
}

type Message struct {
	Role        string
	Text        string
	ToolCalls   []ToolCall
	ToolResults []ToolResult
}

type ToolSpec struct {
	Name        string
	Description string
	Schema      map[string]any
}

// NoToolUse keeps the tool definitions, which the history refers to, but forbids calling them.
type ModelRequest struct {
	System    string
	Messages  []Message
	Tools     []ToolSpec
	NoToolUse bool
	MaxTokens int
}

type Usage struct {
	InputTokens  int
	OutputTokens int
}

type ModelResponse struct {
	Text      string
	ToolCalls []ToolCall
	Usage     Usage
}

// Provider is one model API behind the agent. Stream calls onText with each piece of text as it arrives.
type Provider interface {
	Stream(ctx context.Context, req ModelRequest, onText func(string)) (ModelResponse, error)
}

type Event struct {
	Type     string         `json:"type"`
	Text     string         `json:"text,omitempty"`
	RedFlags []string       `json:"red_flags,omitempty"`
	Action   map[string]any `json:"action,omitempty"`
	Code     string         `json:"code,omitempty"`
}

var Screens = []string{"emergency", "hospitals", "report", "medications", "breathing"}

type AgentLimits struct {
	MaxToolSteps   int
	RequestTimeout time.Duration
	TotalTimeout   time.Duration
	MaxTokens      int
}

type Agent struct {
	provider Provider
	tools    *Service
	safety   *Safety
	reject   PlausibilityTier
	limits   AgentLimits
}

func NewAgent(provider Provider, tools *Service, safety *Safety, reject PlausibilityTier, limits AgentLimits) *Agent {
	return &Agent{provider: provider, tools: tools, safety: safety, reject: reject, limits: limits}
}

type Turn struct {
	Role string `json:"role"`
	Text string `json:"text"`
}

type Outcome struct {
	Usage      Usage
	ModelCalls int
	ToolCalls  int
	Filtered   bool
	Err        error
}

func schema(properties map[string]any, required ...string) map[string]any {
	return map[string]any{"type": "object", "properties": properties, "required": required, "additionalProperties": false}
}

var (
	period    = map[string]any{"type": "integer", "enum": []int{7, 30, 90}, "description": "the period in days"}
	measure   = map[string]any{"type": "integer", "description": "a whole number"}
	dataTools = []ToolSpec{
		{Name: "get_latest_reading", Description: "The patient's latest reading with its status, exactly as the app shows it.", Schema: schema(map[string]any{})},
		{Name: "get_readings_summary", Description: "Count, average, highest, lowest and results per group over 7, 30 or 90 days.", Schema: schema(map[string]any{"period_days": period}, "period_days")},
		{Name: "classify_reading", Description: "The status of a value the patient mentions, by the app's rules and their targets. Use for every judgment about a value.", Schema: schema(map[string]any{"systolic_mmhg": measure, "diastolic_mmhg": measure, "pulse_bpm": measure}, "systolic_mmhg", "diastolic_mmhg")},
		{Name: "get_targets", Description: "The patient's blood pressure and pulse targets and who set them.", Schema: schema(map[string]any{})},
		{Name: "get_medications", Description: "Active medications as typed by the patient, schedules, and doses taken, skipped and missed over 7, 30 or 90 days.", Schema: schema(map[string]any{"period_days": period}, "period_days")},
		{Name: "get_reading_insights", Description: "Descriptive patterns in the last 30 days of readings, the same ones the app shows.", Schema: schema(map[string]any{})},
	}
	classifyOnly = []ToolSpec{dataTools[2]}
	actionTools  = []ToolSpec{
		{Name: "propose_reading", Description: "Show the patient a card to save a reading they just told you. Only use numbers from the patient's latest message. Nothing is saved until they confirm.", Schema: schema(map[string]any{"systolic_mmhg": measure, "diastolic_mmhg": measure, "pulse_bpm": measure}, "systolic_mmhg", "diastolic_mmhg")},
		{Name: "open_screen", Description: "Show the patient a button that opens a screen of the app.", Schema: schema(map[string]any{"screen": map[string]any{"type": "string", "enum": Screens}}, "screen")},
	}
)

func (a *Agent) prompt(language string, consent bool) string {
	access := "You may read this patient's own data with the tools."
	if !consent {
		access = "You have no access to this patient's data. If they ask about their own readings or medications, say they can allow it in the assistant's settings, and answer generally."
	}
	return strings.NewReplacer("{{language}}", language, "{{data_access}}", access).Replace(systemPrompt)
}

var numbers = regexp.MustCompile(`\d{1,3}`)

// mentioned reports whether every value appears as a number in the patient's own message, so the model
// cannot put forward a reading the patient never gave.
func mentioned(message string, values ...int) bool {
	found := numbers.FindAllString(normalize(message), -1)
	for _, v := range values {
		if !slices.Contains(found, strconv.Itoa(v)) {
			return false
		}
	}
	return true
}

func (a *Agent) within(v int, lowest, highest int) bool { return v >= lowest && v <= highest }

func (a *Agent) runTool(ctx context.Context, call ToolCall, offered []ToolSpec, latest string, emit func(Event)) ToolResult {
	if !slices.ContainsFunc(offered, func(t ToolSpec) bool { return t.Name == call.Name }) {
		return ToolResult{CallID: call.ID, Content: "this tool is not available", IsError: true}
	}
	result := func(v any, err error) ToolResult {
		if ie, ok := errors.AsType[*InputError](err); ok {
			return ToolResult{CallID: call.ID, Content: ie.Code, IsError: true}
		}
		if err != nil {
			return ToolResult{CallID: call.ID, Content: "unavailable", IsError: true}
		}
		b, _ := json.Marshal(v)
		return ToolResult{CallID: call.ID, Content: string(b)}
	}
	var in struct {
		PeriodDays    int    `json:"period_days"`
		SystolicMmhg  int    `json:"systolic_mmhg"`
		DiastolicMmhg int    `json:"diastolic_mmhg"`
		PulseBpm      *int   `json:"pulse_bpm"`
		Screen        string `json:"screen"`
	}
	if err := json.Unmarshal(call.Input, &in); err != nil {
		return ToolResult{CallID: call.ID, Content: "invalid_input", IsError: true}
	}
	switch call.Name {
	case "get_latest_reading":
		return result(a.tools.LatestReading(ctx))
	case "get_readings_summary":
		return result(a.tools.ReadingsSummary(ctx, in.PeriodDays))
	case "classify_reading":
		return result(a.tools.ClassifyReading(ctx, ClassifyInput{SystolicMmhg: in.SystolicMmhg, DiastolicMmhg: in.DiastolicMmhg, PulseBpm: in.PulseBpm}))
	case "get_targets":
		return result(a.tools.Targets(ctx))
	case "get_medications":
		return result(a.tools.Medications(ctx, in.PeriodDays))
	case "get_reading_insights":
		return result(a.tools.Insights(ctx))
	case "propose_reading":
		values := []int{in.SystolicMmhg, in.DiastolicMmhg}
		if in.PulseBpm != nil {
			values = append(values, *in.PulseBpm)
		}
		r := a.reject
		pulseOK := in.PulseBpm == nil || a.within(*in.PulseBpm, r.PulseMinBpm, r.PulseMaxBpm)
		if !mentioned(latest, values...) || in.SystolicMmhg <= in.DiastolicMmhg || !pulseOK ||
			!a.within(in.SystolicMmhg, r.PressureMinMmhg, r.PressureMaxMmhg) || !a.within(in.DiastolicMmhg, r.PressureMinMmhg, r.PressureMaxMmhg) {
			return ToolResult{CallID: call.ID, Content: "refused: use only a plausible reading from the patient's latest message", IsError: true}
		}
		action := map[string]any{"kind": "propose_reading", "systolic_mmhg": in.SystolicMmhg, "diastolic_mmhg": in.DiastolicMmhg}
		if in.PulseBpm != nil {
			action["pulse_bpm"] = *in.PulseBpm
		}
		emit(Event{Type: "action", Action: action})
		return ToolResult{CallID: call.ID, Content: "shown to the patient; nothing is saved until they confirm in the app"}
	case "open_screen":
		if !slices.Contains(Screens, in.Screen) {
			return ToolResult{CallID: call.ID, Content: "unknown screen", IsError: true}
		}
		emit(Event{Type: "action", Action: map[string]any{"kind": "open_screen", "screen": in.Screen}})
		return ToolResult{CallID: call.ID, Content: "a button to open it is shown to the patient"}
	}
	return ToolResult{CallID: call.ID, Content: "unknown tool", IsError: true}
}

// sentences releases model text one sentence at a time, each only after the dose filter has passed
// everything said so far; the first failure replaces the answer with the app's deferral.
type sentences struct {
	safety  *Safety
	emit    func(Event)
	pending strings.Builder
	said    strings.Builder
	blocked bool
}

func sentenceEnd(r rune) bool { return strings.ContainsRune(".!?؟\n", r) }

func (s *sentences) write(text string) {
	if s.blocked {
		return
	}
	for _, r := range text {
		s.pending.WriteRune(r)
		if sentenceEnd(r) {
			s.release()
		}
	}
}

func (s *sentences) release() {
	chunk := s.pending.String()
	if s.blocked || strings.TrimSpace(chunk) == "" {
		return
	}
	s.pending.Reset()
	if s.safety.DoseAdvice(s.said.String() + chunk) {
		s.blocked = true
		s.emit(Event{Type: "deferral"})
		return
	}
	s.said.WriteString(chunk)
	s.emit(Event{Type: "text", Text: chunk})
}

// Reply runs one patient message. Red flags are checked before anything else and never reach the model.
func (a *Agent) Reply(ctx context.Context, history []Turn, message, language string, consent bool, emit func(Event)) Outcome {
	ctx, cancel := context.WithTimeout(ctx, a.limits.TotalTimeout)
	defer cancel()

	messages := make([]Message, 0, len(history)+1)
	for _, t := range history {
		messages = append(messages, Message{Role: t.Role, Text: t.Text})
	}
	messages = append(messages, Message{Role: RoleUser, Text: message})
	tools := slices.Concat(classifyOnly, actionTools)
	if consent {
		tools = slices.Concat(dataTools, actionTools)
	}
	out := &sentences{safety: a.safety, emit: emit}
	var outcome Outcome
	for step := 0; ; step++ {
		req := ModelRequest{System: a.prompt(language, consent), Messages: messages, Tools: tools, NoToolUse: step >= a.limits.MaxToolSteps, MaxTokens: a.limits.MaxTokens}
		callCtx, callCancel := context.WithTimeout(ctx, a.limits.RequestTimeout)
		res, err := a.provider.Stream(callCtx, req, out.write)
		callCancel()
		outcome.ModelCalls++
		outcome.Usage.InputTokens += res.Usage.InputTokens
		outcome.Usage.OutputTokens += res.Usage.OutputTokens
		if err != nil {
			outcome.Err = err
			out.release()
			return outcome
		}
		if len(res.ToolCalls) == 0 || req.NoToolUse {
			out.release()
			outcome.Filtered = out.blocked
			return outcome
		}
		out.release()
		results := make([]ToolResult, len(res.ToolCalls))
		for i, call := range res.ToolCalls {
			results[i] = a.runTool(ctx, call, tools, message, emit)
			outcome.ToolCalls++
		}
		messages = append(messages, Message{Role: RoleAssistant, Text: res.Text, ToolCalls: res.ToolCalls}, Message{Role: RoleUser, ToolResults: results})
	}
}
