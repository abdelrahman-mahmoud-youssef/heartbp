package auth

import (
	"bytes"
	"context"
	"encoding/json/v2"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/abdelrahman-mahmoud-youssef/heartbp/backend/internal/platform/config"
)

// Two real implementations: WhatsApp in staging and production, the console in development.
type CodeSender interface {
	Send(ctx context.Context, phoneE164, code string, lifetime time.Duration) error
}

// Sending again cannot succeed: a bad token, an unknown number or a broken template.
type PermanentSendError struct{ Code int }

func (e *PermanentSendError) Error() string {
	return fmt.Sprintf("whatsapp send failed permanently (code %d)", e.Code)
}

type ConsoleSender struct{ Out io.Writer }

func (s ConsoleSender) Send(_ context.Context, _, code string, _ time.Duration) error {
	_, err := fmt.Fprintf(s.Out, "development sign-in code: %s\n", code)
	return err
}

const (
	GraphBaseURL    = "https://graph.facebook.com"
	GraphAPIVersion = "v27.0"
)

type WhatsAppSender struct {
	client  *http.Client
	baseURL string
	cfg     config.WhatsApp
}

func NewWhatsAppSender(client *http.Client, baseURL string, cfg config.WhatsApp) *WhatsAppSender {
	return &WhatsAppSender{client: client, baseURL: strings.TrimRight(baseURL, "/"), cfg: cfg}
}

type graphMessage struct {
	MessagingProduct string        `json:"messaging_product"`
	RecipientType    string        `json:"recipient_type"`
	To               string        `json:"to"`
	Type             string        `json:"type"`
	Template         graphTemplate `json:"template"`
}

type graphTemplate struct {
	Name       string           `json:"name"`
	Language   graphLanguage    `json:"language"`
	Components []graphComponent `json:"components"`
}

type graphLanguage struct {
	Code string `json:"code"`
}

type graphComponent struct {
	Type       string           `json:"type"`
	SubType    string           `json:"sub_type,omitempty"`
	Index      string           `json:"index,omitempty"`
	Parameters []graphParameter `json:"parameters"`
}

type graphParameter struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

type graphError struct {
	Error struct {
		Code int `json:"code"`
	} `json:"error"`
}

// Authentication templates carry the code twice: in the body and in the copy-code button.
func (s *WhatsAppSender) Send(ctx context.Context, phoneE164, code string, _ time.Duration) error {
	body, err := json.Marshal(graphMessage{
		MessagingProduct: "whatsapp",
		RecipientType:    "individual",
		To:               strings.TrimPrefix(phoneE164, "+"),
		Type:             "template",
		Template: graphTemplate{
			Name:     s.cfg.TemplateName,
			Language: graphLanguage{Code: s.cfg.TemplateLanguage},
			Components: []graphComponent{
				{Type: "body", Parameters: []graphParameter{{Type: "text", Text: code}}},
				{Type: "button", SubType: "url", Index: "0", Parameters: []graphParameter{{Type: "text", Text: code}}},
			},
		},
	})
	if err != nil {
		return fmt.Errorf("encode whatsapp message: %w", err)
	}
	url := fmt.Sprintf("%s/%s/%s/messages", s.baseURL, GraphAPIVersion, s.cfg.PhoneNumberID)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("build whatsapp request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+s.cfg.AccessToken)
	req.Header.Set("Content-Type", "application/json")

	res, err := s.client.Do(req)
	if err != nil {
		return fmt.Errorf("whatsapp request: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode/100 == 2 {
		return nil
	}
	var ge graphError
	if err := json.UnmarshalRead(io.LimitReader(res.Body, 64<<10), &ge); err != nil {
		return fmt.Errorf("whatsapp status %d", res.StatusCode)
	}
	if permanentGraphErrors[ge.Error.Code] {
		return &PermanentSendError{Code: ge.Error.Code}
	}
	return fmt.Errorf("whatsapp error code %d", ge.Error.Code)
}

// Meta's guidance is to branch on error.code, not on the HTTP status.
var permanentGraphErrors = map[int]bool{
	0:      true,
	190:    true,
	131026: true,
	131048: true,
	132000: true,
	132001: true,
	132015: true,
	132016: true,
	133010: true,
}
