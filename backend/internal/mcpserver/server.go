package mcpserver

import (
	"context"
	_ "embed"
	"encoding/json/v2"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	mcpauth "github.com/modelcontextprotocol/go-sdk/auth"
	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/modelcontextprotocol/go-sdk/oauthex"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/assistant"
	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/auth"
)

// A copy of clinical.about.disclaimer from the app's translation files; a test fails if they differ.
//
//go:embed disclaimer.json
var disclaimerJSON []byte

type Disclaimer struct {
	Arabic  string `json:"ar"`
	English string `json:"en"`
}

func loadDisclaimer() Disclaimer {
	var d Disclaimer
	if err := json.Unmarshal(disclaimerJSON, &d); err != nil {
		panic(err)
	}
	return d
}

const instructions = `HeartBP is a blood pressure log kept by a patient in Egypt. These tools read that patient's own data and change nothing.
Rules for every answer:
- Present every status, finding and category exactly as a tool returns it. Never judge a reading yourself; use classify_reading for any value the patient mentions.
- Quote numbers only from tool results.
- Never diagnose, and never suggest starting, stopping or changing a medication or a dose. Send every treatment question to the patient's doctor or pharmacist.
- If the patient describes chest pain, trouble breathing, weakness or numbness, trouble speaking, fainting or a severe headache, tell them to call 123 (the ambulance in Egypt) now.
- Include the disclaimer from the tool result, in the patient's language.`

const judgment = " Present the status and findings exactly as returned; do not add your own judgment. Send any treatment question to the patient's doctor."

type Result[T any] struct {
	Result     T          `json:"result"`
	Disclaimer Disclaimer `json:"disclaimer"`
}

type periodInput struct {
	PeriodDays int `json:"period_days" jsonschema:"the period in days: 7, 30 or 90"`
}

type none struct{}

func readOnly(title string) *mcp.ToolAnnotations {
	destructive, openWorld := false, false
	return &mcp.ToolAnnotations{Title: title, ReadOnlyHint: true, DestructiveHint: &destructive, IdempotentHint: true, OpenWorldHint: &openWorld}
}

func tool[In, Out any](d Disclaimer, run func(context.Context, In) (Out, error)) mcp.ToolHandlerFor[In, Result[Out]] {
	return func(ctx context.Context, _ *mcp.CallToolRequest, in In) (*mcp.CallToolResult, Result[Out], error) {
		out, err := run(ctx, in)
		if ie, ok := errors.AsType[*assistant.InputError](err); ok {
			return &mcp.CallToolResult{IsError: true, Content: []mcp.Content{&mcp.TextContent{Text: ie.Code}}}, Result[Out]{}, nil
		}
		return nil, Result[Out]{Result: out, Disclaimer: d}, err
	}
}

func NewServer(tools *assistant.Service) *mcp.Server {
	d := loadDisclaimer()
	s := mcp.NewServer(&mcp.Implementation{Name: "heartbp", Title: "HeartBP", Version: "1.0.0"}, &mcp.ServerOptions{Instructions: instructions})
	mcp.AddTool(s, &mcp.Tool{
		Name:        "get_latest_reading",
		Description: "The patient's most recent blood pressure reading with its status against their targets, or the guideline category when they have no targets." + judgment,
		Annotations: readOnly("Latest reading"),
	}, tool(d, func(ctx context.Context, _ none) (assistant.LatestReadingResult, error) {
		return tools.LatestReading(ctx)
	}))
	mcp.AddTool(s, &mcp.Tool{
		Name:        "get_readings_summary",
		Description: "A summary of the patient's readings over the last 7, 30 or 90 days: count, average, highest, lowest and how many readings fall in each result group, the same numbers as the app's doctor report." + judgment,
		Annotations: readOnly("Readings summary"),
	}, tool(d, func(ctx context.Context, in periodInput) (assistant.SummaryResult, error) {
		return tools.ReadingsSummary(ctx, in.PeriodDays)
	}))
	mcp.AddTool(s, &mcp.Tool{
		Name:        "classify_reading",
		Description: "Classify a blood pressure value the patient mentions, using the app's clinical rules and the patient's targets. Use this for every judgment about a value; it does not save anything. needs_confirmation means the value is unusual and the patient should check their device." + judgment,
		Annotations: readOnly("Classify a reading"),
	}, tool(d, func(ctx context.Context, in assistant.ClassifyInput) (assistant.ClassifyResult, error) {
		return tools.ClassifyReading(ctx, in)
	}))
	mcp.AddTool(s, &mcp.Tool{
		Name:        "get_targets",
		Description: "The blood pressure and pulse targets the patient or their doctor set, and who set them. Targets are changed only in the app or by the doctor.",
		Annotations: readOnly("Targets"),
	}, tool(d, func(ctx context.Context, _ none) (assistant.TargetsResult, error) { return tools.Targets(ctx) }))
	mcp.AddTool(s, &mcp.Tool{
		Name:        "get_medications",
		Description: "The patient's active medications as they typed them, with their schedules and how many doses were taken, skipped or missed over the last 7, 30 or 90 days. Counts cover only doses synced from the patient's phone. Never suggest changing a medication or a dose; send those questions to the doctor or pharmacist.",
		Annotations: readOnly("Medications"),
	}, tool(d, func(ctx context.Context, in periodInput) (assistant.MedicationsResult, error) {
		return tools.Medications(ctx, in.PeriodDays)
	}))
	mcp.AddTool(s, &mcp.Tool{
		Name:        "get_reading_insights",
		Description: "Descriptive patterns in the last 30 days of readings (time of day, weekend, after a missed dose, trend), the same ones the app shows. They describe, they do not diagnose; suggest the patient talk to their doctor about them." + judgment,
		Annotations: readOnly("Reading insights"),
	}, tool(d, func(ctx context.Context, _ none) (assistant.InsightsResult, error) { return tools.Insights(ctx) }))
	return s
}

type Handler struct {
	oauth  *auth.OAuthServer
	tools  *assistant.Service
	logger *slog.Logger
}

func NewHandler(oauth *auth.OAuthServer, tools *assistant.Service, logger *slog.Logger) *Handler {
	return &Handler{oauth: oauth, tools: tools, logger: logger}
}

func (h *Handler) verify(ctx context.Context, token string, _ *http.Request) (*mcpauth.TokenInfo, error) {
	p, err := h.oauth.AuthenticateMCP(ctx, token)
	if errors.Is(err, auth.ErrUnauthorized) {
		return nil, mcpauth.ErrInvalidToken
	}
	if err != nil {
		return nil, err
	}
	return &mcpauth.TokenInfo{UserID: p.PatientID.String(), Scopes: []string{auth.ScopeRead}, Extra: map[string]any{"principal": p}}, nil
}

// admit puts the token's patient in the context the tools read, after the per-account limit.
func (h *Handler) admit(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p := mcpauth.TokenInfoFromContext(r.Context()).Extra["principal"].(auth.Principal)
		if err := h.oauth.AdmitMCP(r.Context(), p.PatientID); err != nil {
			if limited, ok := errors.AsType[*auth.RateLimitedError](err); ok {
				w.Header().Set("Retry-After", strconv.Itoa(int(limited.RetryAfter.Seconds())))
				http.Error(w, "too many requests", http.StatusTooManyRequests)
				return
			}
			h.logger.ErrorContext(r.Context(), "mcp admission failed", "route", r.Pattern)
			http.Error(w, "internal error", http.StatusInternalServerError)
			return
		}
		next.ServeHTTP(w, r.WithContext(auth.WithPrincipal(r.Context(), p)))
	})
}

func (h *Handler) Register(mux *http.ServeMux) {
	resource := h.oauth.Resource()
	metadata := mcpauth.ProtectedResourceMetadataHandler(&oauthex.ProtectedResourceMetadata{
		Resource:               resource,
		AuthorizationServers:   []string{h.oauth.Issuer()},
		ScopesSupported:        []string{auth.ScopeRead},
		BearerMethodsSupported: []string{"header"},
		ResourceName:           "HeartBP",
	})
	mux.Handle("GET /.well-known/oauth-protected-resource/mcp", metadata)
	mux.Handle("GET /.well-known/oauth-protected-resource", metadata)

	server := NewServer(h.tools)
	streamable := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return server }, &mcp.StreamableHTTPOptions{
		Stateless:    true,
		JSONResponse: true,
	})
	bearer := mcpauth.RequireBearerToken(h.verify, &mcpauth.RequireBearerTokenOptions{
		ResourceMetadataURL:    h.oauth.Issuer() + "/.well-known/oauth-protected-resource/mcp",
		Scopes:                 []string{auth.ScopeRead},
		AllowMissingExpiration: true,
	})
	mux.Handle("/mcp", http.NewCrossOriginProtection().Handler(bearer(h.admit(streamable))))
}
