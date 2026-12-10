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

	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

const claudeStream = `event: message_start
data: {"type":"message_start","message":{"id":"msg_1","type":"message","role":"assistant","model":"claude-sonnet-5-5","content":[],"stop_reason":null,"stop_sequence":null,"usage":{"input_tokens":12,"output_tokens":1}}}

event: content_block_start
data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}

event: content_block_delta
data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"أهلا "}}

event: content_block_delta
data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"بحضرتك."}}

event: content_block_stop
data: {"type":"content_block_stop","index":0}

event: content_block_start
data: {"type":"content_block_start","index":1,"content_block":{"type":"tool_use","id":"toolu_1","name":"get_readings_summary","input":{}}}

event: content_block_delta
data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"{\"period_days\":"}}

event: content_block_delta
data: {"type":"content_block_delta","index":1,"delta":{"type":"input_json_delta","partial_json":"30}"}}

event: content_block_stop
data: {"type":"content_block_stop","index":1}

event: message_delta
data: {"type":"message_delta","delta":{"stop_reason":"tool_use","stop_sequence":null},"usage":{"output_tokens":20}}

event: message_stop
data: {"type":"message_stop"}

`

func TestTheAnthropicProviderStreamsTextAndToolCalls(t *testing.T) {
	var request map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &request)
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = fmt.Fprint(w, claudeStream)
	}))
	defer srv.Close()

	p := NewAnthropicProvider("test-key", "claude-sonnet-5-5", option.WithBaseURL(srv.URL))
	var streamed strings.Builder
	res, err := p.Stream(context.Background(), ModelRequest{
		System:    "rules",
		Messages:  []Message{{Role: RoleUser, Text: "ضغطي"}, {Role: RoleAssistant, ToolCalls: []ToolCall{{ID: "toolu_0", Name: "get_targets", Input: []byte(`{}`)}}}, {Role: RoleUser, ToolResults: []ToolResult{{CallID: "toolu_0", Content: `{"set":false}`}}}},
		Tools:     dataTools,
		NoToolUse: true,
		MaxTokens: 100,
	}, func(s string) { streamed.WriteString(s) })
	if err != nil {
		t.Fatal(err)
	}
	if streamed.String() != "أهلا بحضرتك." || res.Text != "أهلا بحضرتك." {
		t.Fatalf("text = %q / %q", streamed.String(), res.Text)
	}
	if len(res.ToolCalls) != 1 || res.ToolCalls[0].Name != "get_readings_summary" || string(res.ToolCalls[0].Input) != `{"period_days":30}` {
		t.Fatalf("tool calls = %+v", res.ToolCalls)
	}
	if res.Usage.InputTokens != 12 || res.Usage.OutputTokens != 20 {
		t.Fatalf("usage = %+v", res.Usage)
	}
	if request["model"] != "claude-sonnet-5-5" || request["tool_choice"].(map[string]any)["type"] != "none" || len(request["tools"].([]any)) != len(dataTools) {
		t.Fatalf("request = model %v, tool_choice %v", request["model"], request["tool_choice"])
	}
	messages := request["messages"].([]any)
	if len(messages) != 3 || messages[1].(map[string]any)["role"] != "assistant" {
		t.Fatalf("messages = %d", len(messages))
	}
}
