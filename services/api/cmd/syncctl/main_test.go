package main

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
)

func TestSyncctlCommands(t *testing.T) {
	repoConfig := filepath.Join("..", "..", "..", "..", "config")

	t.Run("validate-config validates real repo config cleanly", func(t *testing.T) {
		var out, errBuf bytes.Buffer
		if err := runCLI(context.Background(), []string{"validate-config", "--config-dir", repoConfig}, &out, &errBuf, http.DefaultClient); err != nil {
			t.Fatalf("validate-config failed: %v", err)
		}
		if !strings.Contains(out.String(), "OK:") {
			t.Fatalf("unexpected output: %q", out.String())
		}
	})

	t.Run("rollback enforces reason and sends Bearer INTERNAL_API_TOKEN", func(t *testing.T) {
		tok := t.Name() + "-tok"
		t.Setenv("INTERNAL_API_TOKEN", tok)

		var gotPath, gotAuth string
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			gotPath = r.URL.Path
			gotAuth = r.Header.Get("Authorization")
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"activated_version_id":"ver-001"}`))
		}))
		defer srv.Close()

		var out, errBuf bytes.Buffer
		// Tanpa reason -> ditolak client-side sebelum memanggil server
		if err := runCLI(context.Background(), []string{"rollback", "--api-url", srv.URL, "--slug", "pdrb-lu", "--target-version", "ver-001"}, &out, &errBuf, srv.Client()); err == nil {
			t.Fatal("expected error when --reason empty")
		}

		// Dengan reason -> sukses 200
		if err := runCLI(context.Background(), []string{"rollback", "--api-url", srv.URL, "--slug", "pdrb-lu", "--target-version", "ver-001", "--reason", "Koreksi Q1"}, &out, &errBuf, srv.Client()); err != nil {
			t.Fatalf("rollback failed: %v", err)
		}
		if gotPath != "/api/v1/internal/datasets/pdrb-lu/rollback" {
			t.Fatalf("path = %q", gotPath)
		}
		if gotAuth != "Bearer "+tok {
			t.Fatalf("auth header mismatch")
		}
	})

	t.Run("sync and retention send CRON_SECRET to cron/maintenance endpoints", func(t *testing.T) {
		cronKey := t.Name() + "-cron"
		t.Setenv("CRON_SECRET", cronKey)

		var paths []string
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Authorization") != "Bearer "+cronKey {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			paths = append(paths, r.URL.Path)
			w.WriteHeader(http.StatusAccepted)
			_, _ = w.Write([]byte(`{"status":"QUEUED"}`))
		}))
		defer srv.Close()

		var out, errBuf bytes.Buffer
		if err := runCLI(context.Background(), []string{"sync", "--api-url", srv.URL, "--source-key", "src_pdrb_sulsel"}, &out, &errBuf, srv.Client()); err != nil {
			t.Fatalf("sync failed: %v", err)
		}
		if err := runCLI(context.Background(), []string{"retention", "--api-url", srv.URL}, &out, &errBuf, srv.Client()); err != nil {
			t.Fatalf("retention failed: %v", err)
		}
		if len(paths) != 2 || paths[0] != "/api/v1/internal/cron/sync" || paths[1] != "/api/v1/internal/maintenance/retention" {
			t.Fatalf("unexpected paths: %v", paths)
		}
	})
}
