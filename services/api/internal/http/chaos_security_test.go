package http

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"nerasync-dashboard/services/api/internal/domain"
)

type failingPublicStore struct{}

func (failingPublicStore) ListPublicDatasets(context.Context) ([]PublicDataset, error) {
	return nil, errors.New("neon tcp connection refused")
}

func (failingPublicStore) GetPublicDatasetBySlug(context.Context, string) (*PublicDataset, bool, error) {
	return nil, false, errors.New("neon tcp connection refused")
}

func (failingPublicStore) ListPublicObservations(context.Context, string, string) ([]domain.Observation, error) {
	return nil, errors.New("neon tcp connection refused")
}

func (failingPublicStore) ListPublicClassifications(context.Context, domain.ClassificationScheme) ([]PublicClassification, error) {
	return nil, errors.New("neon tcp connection refused")
}

func (failingPublicStore) ListPublicGlossary(context.Context) ([]PublicGlossaryTerm, error) {
	return nil, errors.New("neon tcp connection refused")
}

func TestChaosResilienceAndSecurityHeaders(t *testing.T) {
	t.Parallel()

	// Chaos Scenario 1: DB Down Total -> fail-closed 503 RFC 9457 tanpa stack trace + security headers
	t.Run("Chaos-1: DB outage fails closed with 503 RFC 9457 and OWASP security headers", func(t *testing.T) {
		t.Parallel()
		router := NewRouterWithDeps(RouterDeps{
			AppEnv:      "production",
			Pinger:      stubPinger{configured: true, err: errors.New("dial tcp timeout")},
			PublicStore: failingPublicStore{},
		})

		for _, path := range []string{"/readyz", "/api/v1/public/summary", "/api/v1/public/datasets/pdrb-lu/bundle"} {
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
			if rec.Code != http.StatusServiceUnavailable {
				t.Fatalf("GET %s = %d, want 503", path, rec.Code)
			}
			if strings.Contains(rec.Body.String(), "tcp") || strings.Contains(rec.Body.String(), "neon") {
				t.Fatalf("GET %s leaked internal DB error details: %s", path, rec.Body.String())
			}
			if rec.Header().Get("X-Content-Type-Options") != "nosniff" {
				t.Fatalf("missing X-Content-Type-Options on %s", path)
			}
			if rec.Header().Get("X-Frame-Options") != "DENY" {
				t.Fatalf("missing X-Frame-Options DENY on %s", path)
			}
			if !strings.Contains(rec.Header().Get("Content-Security-Policy"), "frame-ancestors 'none'") {
				t.Fatalf("missing CSP frame-ancestors none on %s", path)
			}
		}
	})

	// Chaos Scenario 2: Cold Start Webhook -> 202 Accepted segera (< 100 ms)
	t.Run("Chaos-2: webhook returns 202 Accepted immediately during cold-start async dispatch", func(t *testing.T) {
		t.Parallel()
		now := time.Date(2026, 6, 1, 4, 0, 0, 0, time.UTC)
		key := t.Name() + "-hmac"
		ts := strconv.FormatInt(now.Unix(), 10)
		nonce := "chaos-cold-start-nonce"
		body := []byte(`{"source_key":"src_pdrb_sulsel","event":"publish","actor_email":"pj.neraca@bps.go.id"}`)

		dispatcher := &stubWebhookDispatcher{runs: map[string]*WebhookRunStatus{}}
		router := NewRouterWithDeps(RouterDeps{
			AppEnv: "production",
			Now:    func() time.Time { return now },
			Webhook: WebhookConfig{
				Secrets:         []string{key},
				ReleaseOfficers: []string{"pj.neraca@bps.go.id"},
				Dispatcher:      dispatcher,
			},
		})

		start := time.Now()
		req := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/gsheets", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Sinergi-Timestamp", ts)
		req.Header.Set("X-Sinergi-Nonce", nonce)
		req.Header.Set("X-Sinergi-Signature", SignWebhookPayload(key, ts, nonce, body))
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		elapsed := time.Since(start)

		if rec.Code != http.StatusAccepted {
			t.Fatalf("webhook status = %d, want 202", rec.Code)
		}
		if elapsed > 500*time.Millisecond {
			t.Fatalf("webhook took %v, expected immediate 202 response", elapsed)
		}
	})

	// Chaos Scenario 5: Simulasi Rollback Darurat -> versi publik langsung kembali & cache invalidasi
	t.Run("Chaos-5: emergency rollback immediately restores previous public version and invalidates LRU cache", func(t *testing.T) {
		t.Parallel()
		now := time.Date(2026, 6, 1, 4, 0, 0, 0, time.UTC)
		adminTok := t.Name() + "-admin"

		store := &stubPublicStore{
			datasets: map[string]PublicDataset{
				"pdrb-lu": {
					Slug: "pdrb-lu", Title: "PDRB LU", Visibility: "public",
					VersionStatus: "PUBLISHED", ActiveVersionID: "ver-bad-2",
					VersionNumber: 2, Checksum: "bad222222222",
					PublishAt: now.Add(-time.Minute), ClassificationScheme: domain.SchemePDRBLU,
				},
			},
		}
		cache, err := NewPublicCache(16, 15*time.Minute, func() time.Time { return now })
		if err != nil {
			t.Fatalf("NewPublicCache: %v", err)
		}

		audit := &stubAuditLogger{}
		rbSvc := rollbackFunc(func(_ context.Context, slug string, req RollbackRequest) (*RollbackResult, error) {
			store.mu.Lock()
			ds := store.datasets[slug]
			prev := ds.ActiveVersionID
			ds.ActiveVersionID = req.TargetVersionID
			ds.VersionNumber = 1
			ds.Checksum = "good11111111"
			store.datasets[slug] = ds
			store.mu.Unlock()
			return &RollbackResult{
				DatasetSlug:      slug,
				PreviousVersion:  prev,
				ActivatedVersion: req.TargetVersionID,
				Reason:           req.Reason,
				RolledBackAt:     now,
			}, nil
		})

		router := NewRouterWithDeps(RouterDeps{
			AppEnv:      "production",
			PublicStore: store,
			PublicCache: cache,
			Now:         func() time.Time { return now },
			Internal: InternalConfig{
				InternalTokens: []string{adminTok},
				Rollback:       rbSvc,
				Audit:          audit,
			},
		})

		// 1. Prime cache dengan versi bermasalah
		recBad := httptest.NewRecorder()
		router.ServeHTTP(recBad, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/bundle", nil))
		if recBad.Code != http.StatusOK || !strings.Contains(recBad.Body.String(), "ver-bad-2") {
			t.Fatalf("expected ver-bad-2 initially, got %d %s", recBad.Code, recBad.Body.String())
		}

		// 2. Jalankan emergency rollback ber-audit
		rbReq := httptest.NewRequest(http.MethodPost, "/api/v1/internal/datasets/pdrb-lu/rollback", strings.NewReader(`{"target_version_id":"ver-good-1","reason":"Koreksi darurat angka Q1","actor":"ops@bps.go.id"}`))
		rbReq.Header.Set("Authorization", "Bearer "+adminTok)
		rbRec := httptest.NewRecorder()
		router.ServeHTTP(rbRec, rbReq)
		if rbRec.Code != http.StatusOK {
			t.Fatalf("rollback status = %d, want 200", rbRec.Code)
		}

		// 3. Permintaan publik berikutnya langsung MISS cache lama dan mengembalikan ver-good-1
		recRestored := httptest.NewRecorder()
		router.ServeHTTP(recRestored, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/bundle", nil))
		if recRestored.Code != http.StatusOK || recRestored.Header().Get("X-Cache") != "MISS" || !strings.Contains(recRestored.Body.String(), "ver-good-1") {
			t.Fatalf("expected restored ver-good-1 with X-Cache MISS, got %d cache=%s body=%s", recRestored.Code, recRestored.Header().Get("X-Cache"), recRestored.Body.String())
		}
		if len(audit.snapshot()) == 0 {
			t.Fatal("expected rollback audit log entry")
		}
	})
}

type rollbackFunc func(ctx context.Context, slug string, req RollbackRequest) (*RollbackResult, error)

func (f rollbackFunc) RollbackDataset(ctx context.Context, slug string, req RollbackRequest) (*RollbackResult, error) {
	return f(ctx, slug, req)
}
