package assistant

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json/v2"
	"fmt"
	"net/http"
	"slices"
	"strings"
)

// OpenAICompatibleProvider calls any chat completions API in OpenAI's shape (Groq, OpenRouter, a local
// server), streaming, with tools.
type OpenAICompatibleProvider struct {
	client  *http.Client
	baseURL string
	apiKey  string
	model   string
}

func NewOpenAICompatibleProvider(baseURL, apiKey, model string) *OpenAICompatibleProvider {
	return &OpenAICompatibleProvider{client: &http.Client{}, baseURL: strings.TrimSuffix(baseURL, "/"), apiKey: apiKey, model: model}
}

type oaFunction struct {
	Name        string         `json:"name"`
	Description string         `json:"description,omitempty"`
	Parameters  map[string]any `json:"parameters,omitempty"`
	Arguments   string         `json:"arguments,omitempty"`
}

type oaToolCall struct {
	Index    *int       `json:"index,omitempty"`
	ID       string     `json:"id,omitempty"`
	Type     string     `json:"type,omitempty"`
	Function oaFunction `json:"function"`
}

type oaMessage struct {
	Role       string       `json:"role"`
	Content    *string      `json:"content"`
	ToolCalls  []oaToolCall `json:"tool_calls,omitempty"`
	ToolCallID string       `json:"tool_call_id,omitempty"`
}

type oaTool struct {
	Type     string     `json:"type"`
	Function oaFunction `json:"function"`
}

type oaRequest struct {
	Model         string         `json:"model"`
	Messages      []oaMessage    `json:"messages"`
	Tools         []oaTool       `json:"tools,omitempty"`
	ToolChoice    string         `json:"tool_choice,omitempty"`
	MaxTokens     int            `json:"max_tokens"`
	Stream        bool           `json:"stream"`
	StreamOptions map[string]any `json:"stream_options"`
}

type oaChunk struct {
	Choices []struct {
		Delta struct {
			Content   string       `json:"content"`
			ToolCalls []oaToolCall `json:"tool_calls"`
		} `json:"delta"`
	} `json:"choices"`
	Usage *struct {
		PromptTokens     int `json:"prompt_tokens"`
		CompletionTokens int `json:"completion_tokens"`
	} `json:"usage"`
}

func strPtr(s string) *string { return &s }

func toOAMessages(system string, messages []Message) []oaMessage {
	out := []oaMessage{{Role: "system", Content: strPtr(system)}}
	for _, m := range messages {
		for _, r := range m.ToolResults {
			out = append(out, oaMessage{Role: "tool", Content: strPtr(r.Content), ToolCallID: r.CallID})
		}
		if len(m.ToolResults) > 0 {
			continue
		}
		msg := oaMessage{Role: m.Role, Content: strPtr(m.Text)}
		for _, c := range m.ToolCalls {
			msg.ToolCalls = append(msg.ToolCalls, oaToolCall{ID: c.ID, Type: "function", Function: oaFunction{Name: c.Name, Arguments: string(c.Input)}})
		}
		if m.Text == "" && len(msg.ToolCalls) > 0 {
			msg.Content = nil
		}
		out = append(out, msg)
	}
	return out
}

func (p *OpenAICompatibleProvider) Stream(ctx context.Context, req ModelRequest, onText func(string)) (ModelResponse, error) {
	body := oaRequest{
		Model: p.model, Messages: toOAMessages(req.System, req.Messages), MaxTokens: req.MaxTokens,
		Stream: true, StreamOptions: map[string]any{"include_usage": true},
	}
	for _, t := range req.Tools {
		body.Tools = append(body.Tools, oaTool{Type: "function", Function: oaFunction{Name: t.Name, Description: t.Description, Parameters: t.Schema}})
	}
	if len(body.Tools) > 0 && req.NoToolUse {
		body.ToolChoice = "none"
	}
	payload, err := json.Marshal(body)
	if err != nil {
		return ModelResponse{}, fmt.Errorf("encode chat request: %w", err)
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, p.baseURL+"/chat/completions", bytes.NewReader(payload))
	if err != nil {
		return ModelResponse{}, fmt.Errorf("build chat request: %w", err)
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "text/event-stream")
	httpReq.Header.Set("Authorization", "Bearer "+p.apiKey)
	res, err := p.client.Do(httpReq)
	if err != nil {
		return ModelResponse{}, fmt.Errorf("send chat request: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return ModelResponse{}, fmt.Errorf("chat completions status %d", res.StatusCode)
	}

	var out ModelResponse
	calls := map[int]*ToolCall{}
	var order []int
	scanner := bufio.NewScanner(res.Body)
	scanner.Buffer(make([]byte, 0, 64<<10), 1<<20)
	for scanner.Scan() {
		data, ok := strings.CutPrefix(scanner.Text(), "data: ")
		if !ok || data == "[DONE]" {
			continue
		}
		var chunk oaChunk
		if err := json.Unmarshal([]byte(data), &chunk); err != nil {
			return ModelResponse{}, fmt.Errorf("decode chat chunk: %w", err)
		}
		if chunk.Usage != nil {
			out.Usage = Usage{InputTokens: chunk.Usage.PromptTokens, OutputTokens: chunk.Usage.CompletionTokens}
		}
		for _, choice := range chunk.Choices {
			if choice.Delta.Content != "" {
				out.Text += choice.Delta.Content
				onText(choice.Delta.Content)
			}
			for _, tc := range choice.Delta.ToolCalls {
				i := 0
				if tc.Index != nil {
					i = *tc.Index
				}
				call, seen := calls[i]
				if !seen {
					call = &ToolCall{}
					calls[i] = call
					order = append(order, i)
				}
				if tc.ID != "" {
					call.ID = tc.ID
				}
				if tc.Function.Name != "" {
					call.Name = tc.Function.Name
				}
				call.Input = append(call.Input, tc.Function.Arguments...)
			}
		}
	}
	if err := scanner.Err(); err != nil {
		return ModelResponse{}, fmt.Errorf("read chat stream: %w", err)
	}
	slices.Sort(order)
	for _, i := range order {
		call := *calls[i]
		if len(call.Input) == 0 {
			call.Input = []byte(`{}`)
		}
		out.ToolCalls = append(out.ToolCalls, call)
	}
	return out, nil
}
