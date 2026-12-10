package mcpserver

import (
	"encoding/json/v2"
	"os"
	"testing"
)

func appDisclaimer(t *testing.T, raw []byte) string {
	t.Helper()
	var file struct {
		Clinical struct {
			About struct {
				Disclaimer string `json:"disclaimer"`
			} `json:"about"`
		} `json:"clinical"`
	}
	if err := json.Unmarshal(raw, &file); err != nil {
		t.Fatal(err)
	}
	return file.Clinical.About.Disclaimer
}

func TestTheDisclaimerMatchesTheAppsTranslations(t *testing.T) {
	d := loadDisclaimer()
	arFile, err := os.ReadFile("../../../mobile/src/core/i18n/ar.json")
	if err != nil {
		t.Fatal(err)
	}
	enFile, err := os.ReadFile("../../../mobile/src/core/i18n/en.json")
	if err != nil {
		t.Fatal(err)
	}
	ar, en := appDisclaimer(t, arFile), appDisclaimer(t, enFile)
	if d.Arabic == "" || d.Arabic != ar || d.English != en {
		t.Fatal("disclaimer.json differs from clinical.about.disclaimer in the app's translations; copy it")
	}
}
