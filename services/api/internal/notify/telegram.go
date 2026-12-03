package notify

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	apisync "nerasync-dashboard/services/api/internal/sync"
)

// TelegramDispatcher mengirim peringatan kegagalan/anomali ke grup/chat Telegram Tim IT.
type TelegramDispatcher struct {
	BotToken string
	ChatID   string
	BaseURL  string
	Client   *http.Client
}

// NewTelegramDispatcher membangun dispatcher Telegram dengan timeout eksplisit.
func NewTelegramDispatcher(botToken, chatID string) *TelegramDispatcher {
	return &TelegramDispatcher{
		BotToken: strings.TrimSpace(botToken),
		ChatID:   strings.TrimSpace(chatID),
		BaseURL:  "https://api.telegram.org",
		Client:   &http.Client{Timeout: 10 * time.Second},
	}
}

// SendAlert memformat dan mengirim ringkasan alert tanpa membocorkan token pada pesan error.
func (t *TelegramDispatcher) SendAlert(ctx context.Context, event apisync.AlertEvent) error {
	if t.BotToken == "" || t.ChatID == "" {
		return errors.New("telegram bot token or chat id is empty")
	}
	baseURL := strings.TrimRight(t.BaseURL, "/")
	if baseURL == "" {
		baseURL = "https://api.telegram.org"
	}
	client := t.Client
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}

	payload := map[string]string{
		"chat_id": t.ChatID,
		"text":    FormatAlertMessage(event),
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal telegram payload: %w", err)
	}

	endpoint := fmt.Sprintf("%s/bot%s/sendMessage", baseURL, t.BotToken)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return errors.New("failed to build telegram request")
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := client.Do(req)
	if err != nil {
		return errors.New("failed to reach telegram bot api")
	}
	defer func() {
		_ = resp.Body.Close()
	}()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("telegram bot api returned HTTP %d", resp.StatusCode)
	}
	return nil
}

// FormatAlertMessage menyusun ringkasan alert operasional bebas rahasia (maks 5 isu teratas).
func FormatAlertMessage(event apisync.AlertEvent) string {
	var b strings.Builder
	fmt.Fprintf(&b, "[SINERGI ALERT] Status: %s\n", event.Status)
	fmt.Fprintf(&b, "Sumber: %s | Pemicu: %s\n", event.SourceKey, event.Trigger)
	if event.SyncRunID != "" {
		fmt.Fprintf(&b, "Run ID: %s\n", event.SyncRunID)
	}
	if event.Summary != "" {
		fmt.Fprintf(&b, "Ringkasan: %s\n", event.Summary)
	}
	maxIssues := len(event.Issues)
	if maxIssues > 5 {
		maxIssues = 5
	}
	for i := 0; i < maxIssues; i++ {
		iss := event.Issues[i]
		fmt.Fprintf(&b, "- [%s] %s (%s): %s\n", iss.Severity, iss.RuleCode, iss.CellRef, iss.Message)
	}
	return strings.TrimSpace(b.String())
}
