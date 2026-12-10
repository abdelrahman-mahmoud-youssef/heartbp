package assistant

import (
	"context"
	"encoding/json/v2"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const chatStream = `data: {"choices":[{"delta":{"role":"assistant","content":"أهلا "}}]}

data: {"choices":[{"delta":{"content":"بحضرتك."}}]}

data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"get_readings_summary","arguments":"{\"period_"}}]}}]}

data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"days\":7}"}}]}}]}

data: {"choices":[],"usage":{"prompt_tokens":40,"completion_tokens":9}}

data: [DONE]

`

func TestTheOpenAICompatibleProviderStreamsTextAndToolCalls(t *testing.T) {
	var request map[string]any
	var auth string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		auth = r.Header.Get("Authorization")
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &request)
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = fmt.Fprint(w, chatStream)
	}))
	defer srv.Close()

	p := NewOpenAICompatibleProvider(srv.URL+"/", "test-key", "some-model")
	var streamed strings.Builder
	res, err := p.Stream(context.Background(), ModelRequest{
		System: "rules",
		Messages: []Message{
			{Role: RoleUser, Text: "ضغطي"},
			{Role: RoleAssistant, ToolCalls: []ToolCall{{ID: "call_0", Name: "get_targets", Input: []byte(`{}`)}}},
			{Role: RoleUser, ToolResults: []ToolResult{{CallID: "call_0", Content: `{"set":false}`}}},
		},
		Tools:     dataTools,
		NoToolUse: true,
		MaxTokens: 100,
	}, func(s string) { streamed.WriteString(s) })
	if err != nil {
		t.Fatal(err)
	}
	if streamed.String() != "أهلا بحضرتك." || res.Text != "أهلا بحضرتك." {
		t.Fatalf("text = %q", streamed.String())
	}
	if len(res.ToolCalls) != 1 || res.ToolCalls[0].ID != "call_1" || string(res.ToolCalls[0].Input) != `{"period_days":7}` {
		t.Fatalf("tool calls = %+v", res.ToolCalls)
	}
	if res.Usage != (Usage{InputTokens: 40, OutputTokens: 9}) {
		t.Fatalf("usage = %+v", res.Usage)
	}
	if auth != "Bearer test-key" || request["model"] != "some-model" || request["tool_choice"] != "none" || request["stream"] != true {
		t.Fatalf("request = %v", request)
	}
	roles := []string{}
	for _, m := range request["messages"].([]any) {
		roles = append(roles, m.(map[string]any)["role"].(string))
	}
	if strings.Join(roles, ",") != "system,user,assistant,tool" {
		t.Fatalf("roles = %v", roles)
	}
}

func TestTheOpenAICompatibleProviderReportsAFailedCall(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusTooManyRequests)
	}))
	defer srv.Close()
	_, err := NewOpenAICompatibleProvider(srv.URL, "k", "m").Stream(context.Background(), ModelRequest{MaxTokens: 10}, func(string) {})
	if err == nil || strings.Contains(err.Error(), "k") && !strings.Contains(err.Error(), "429") {
		t.Fatalf("err = %v", err)
	}
}
