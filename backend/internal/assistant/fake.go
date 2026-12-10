package assistant

import (
	"context"
	"sync"
)

// FakeProvider answers from a script, for tests and for running without a model key.
type FakeProvider struct {
	mu       sync.Mutex
	script   func(ModelRequest) ModelResponse
	requests []ModelRequest
}

func NewFakeProvider(script func(ModelRequest) ModelResponse) *FakeProvider {
	if script == nil {
		script = func(ModelRequest) ModelResponse {
			return ModelResponse{Text: "This is a test reply from the fake model."}
		}
	}
	return &FakeProvider{script: script}
}

func (f *FakeProvider) Stream(ctx context.Context, req ModelRequest, onText func(string)) (ModelResponse, error) {
	f.mu.Lock()
	f.requests = append(f.requests, req)
	f.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return ModelResponse{}, err
	}
	res := f.script(req)
	if err := ctx.Err(); err != nil {
		return ModelResponse{}, err
	}
	for _, piece := range splitPieces(res.Text, 7) {
		onText(piece)
	}
	if res.Usage == (Usage{}) {
		res.Usage = Usage{InputTokens: 100, OutputTokens: len([]rune(res.Text))}
	}
	return res, nil
}

func (f *FakeProvider) Requests() []ModelRequest {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]ModelRequest(nil), f.requests...)
}

func splitPieces(text string, size int) []string {
	runes := []rune(text)
	var pieces []string
	for len(runes) > 0 {
		n := min(size, len(runes))
		pieces = append(pieces, string(runes[:n]))
		runes = runes[n:]
	}
	return pieces
}
