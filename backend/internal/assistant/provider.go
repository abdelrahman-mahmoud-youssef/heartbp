package assistant

import "github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"

func AgentLimitsFrom(cfg config.AssistantConfig) AgentLimits {
	return AgentLimits{MaxToolSteps: cfg.MaxToolSteps, RequestTimeout: cfg.RequestTimeout, TotalTimeout: cfg.TotalTimeout, MaxTokens: cfg.MaxTokens}
}

// NewProvider returns nil when no provider is configured, which keeps the assistant unavailable.
func NewProvider(cfg config.AssistantConfig) Provider {
	switch cfg.Provider {
	case "fake":
		return NewFakeProvider(nil)
	case "anthropic":
		return NewAnthropicProvider(cfg.APIKey, cfg.Model)
	case "openai_compatible":
		return NewOpenAICompatibleProvider(cfg.BaseURL, cfg.APIKey, cfg.Model)
	}
	return nil
}
