package notify_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"nerasync-dashboard/services/api/internal/domain"
	"nerasync-dashboard/services/api/internal/notify"
	syncpkg "nerasync-dashboard/services/api/internal/sync"
)

func TestTelegramDispatcher(t *testing.T) {
	t.Parallel()

	t.Run("SendAlert delivers formatted payload capped at 5 issues", func(t *testing.T) {
		t.Parallel()

		var gotPath string
		var gotPayload map[string]string

		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			gotPath = r.URL.Path
			if err := json.NewDecoder(r.Body).Decode(&gotPayload); err != nil {
				t.Errorf("decode payload: %v", err)
			}
			w.WriteHeader(http.StatusOK)
		}))
		defer srv.Close()

		dispatcher := notify.NewTelegramDispatcher("123456:FAKE_TEST_BOT_TOKEN", "-100999888")
		dispatcher.BaseURL = srv.URL
		dispatcher.Client = srv.Client()

		issues := make([]syncpkg.ValidationIssue, 7)
		for i := range issues {
			issues[i] = syncpkg.ValidationIssue{
				Severity:  syncpkg.SeverityError,
				RuleCode:  domain.RuleCellError,
				SheetName: "LU_ADHK",
				CellRef:   fmt.Sprintf("'LU_ADHK'!C%d", i+3),
				Message:   "Rumus #REF! terdeteksi",
			}
		}

		err := dispatcher.SendAlert(context.Background(), syncpkg.AlertEvent{
			SourceKey: "src_pdrb_lu",
			Trigger:   "webhook",
			SyncRunID: "run-001",
			Status:    syncpkg.SyncStatusFailedValidation,
			Summary:   "Validasi gagal pada 7 sel",
			Issues:    issues,
		})
		if err != nil {
			t.Fatalf("SendAlert err: %v", err)
		}

		if gotPath != "/bot123456:FAKE_TEST_BOT_TOKEN/sendMessage" {
			t.Fatalf("path = %q", gotPath)
		}
		if gotPayload["chat_id"] != "-100999888" {
			t.Fatalf("chat_id = %q", gotPayload["chat_id"])
		}
		if !strings.Contains(gotPayload["text"], "src_pdrb_lu") ||
			!strings.Contains(gotPayload["text"], "'LU_ADHK'!C7") ||
			strings.Contains(gotPayload["text"], "'LU_ADHK'!C8") {
			t.Fatalf("unexpected alert text (expected max 5 issues C3..C7): %q", gotPayload["text"])
		}
	})

	t.Run("SendAlert returns sanitized error without leaking bot token on 500", func(t *testing.T) {
		t.Parallel()

		const secretToken = "999999:SUPER_SECRET_TOKEN_XYZ"
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(http.StatusInternalServerError)
		}))
		defer srv.Close()

		dispatcher := notify.NewTelegramDispatcher(secretToken, "-100999")
		dispatcher.BaseURL = srv.URL
		dispatcher.Client = srv.Client()

		err := dispatcher.SendAlert(context.Background(), syncpkg.AlertEvent{
			SourceKey: "src_test",
			Status:    syncpkg.SyncStatusFailedSource,
			Summary:   "Drive timeout",
		})
		if err == nil {
			t.Fatal("expected error on HTTP 500")
		}
		if strings.Contains(err.Error(), secretToken) {
			t.Fatalf("error leaked raw bot token: %v", err)
		}
	})

	t.Run("unconfigured dispatcher fails safely without panic", func(t *testing.T) {
		t.Parallel()
		dispatcher := notify.NewTelegramDispatcher("", "")
		err := dispatcher.SendAlert(context.Background(), syncpkg.AlertEvent{SourceKey: "src"})
		if err == nil {
			t.Fatal("expected error when Telegram config empty")
		}
	})
}
