package http

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type stubInternalOps struct {
	syncCalls    int
	dryRunCalls  int
	approveCalls int
	rejectCalls  int
	restoreCalls int
}

func (s *stubInternalOps) SyncConfig(_ context.Context, req ConfigSyncRequest) (*ConfigSyncResult, error) {
	s.syncCalls++
	return &ConfigSyncResult{
		SourcesUpserted:  len(req.Sources),
		DatasetsUpserted: len(req.Datasets),
		SyncedAt:         time.Date(2026, 5, 1, 10, 0, 0, 0, time.UTC),
	}, nil
}

func (s *stubInternalOps) DryRunMapping(_ context.Context, req MappingDryRunRequest) (*MappingDryRunResult, error) {
	s.dryRunCalls++
	return &MappingDryRunResult{
		SourceKey:  req.SourceKey,
		Status:     "SUCCESS",
		RowsMapped: 42,
		Issues:     []WebhookRunIssue{},
	}, nil
}

func (s *stubInternalOps) GetVersionDiff(_ context.Context, versionID string) (*VersionDiffResult, bool, error) {
	if versionID != "ver-002" {
		return nil, false, nil
	}
	return &VersionDiffResult{
		VersionID:       versionID,
		ActiveVersionID: "ver-001",
		AddedRows:       10,
		ModifiedRows:    2,
		RemovedRows:     0,
		GeneratedAt:     time.Date(2026, 5, 1, 10, 0, 0, 0, time.UTC),
	}, true, nil
}

func (s *stubInternalOps) ApproveVersion(_ context.Context, versionID string, req VersionActionRequest) (*VersionActionResult, error) {
	s.approveCalls++
	return &VersionActionResult{VersionID: versionID, Status: "PUBLISHED", Reason: req.Reason, UpdatedAt: time.Now().UTC()}, nil
}

func (s *stubInternalOps) RejectVersion(_ context.Context, versionID string, req VersionActionRequest) (*VersionActionResult, error) {
	s.rejectCalls++
	return &VersionActionResult{VersionID: versionID, Status: "REJECTED", Reason: req.Reason, UpdatedAt: time.Now().UTC()}, nil
}

func (s *stubInternalOps) RestoreArchive(_ context.Context, versionID string, req VersionActionRequest) (*VersionActionResult, error) {
	s.restoreCalls++
	return &VersionActionResult{VersionID: versionID, Status: "RESTORED", Reason: req.Reason, UpdatedAt: time.Now().UTC()}, nil
}

type stubMaintenance struct {
	calls int
}

func (m *stubMaintenance) RunRetention(_ context.Context) (*RetentionResult, error) {
	m.calls++
	return &RetentionResult{
		ArchivedVersions: 3,
		PrunedNonces:     12,
		ExecutedAt:       time.Date(2026, 5, 1, 10, 0, 0, 0, time.UTC),
	}, nil
}

func TestInternalOpsEndpointsAndAudit(t *testing.T) {
	t.Parallel()

	adminTok := t.Name() + "-admin"
	cronTok := t.Name() + "-cron"

	ops := &stubInternalOps{}
	maint := &stubMaintenance{}
	audit := &stubAuditLogger{}

	router := NewRouterWithDeps(RouterDeps{
		AppEnv: "production",
		Internal: InternalConfig{
			InternalTokens: []string{adminTok},
			CronSecrets:    []string{cronTok},
			Ops:            ops,
			Maintenance:    maint,
			Audit:          audit,
		},
	})

	doReq := func(method, path, token, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	// 1. config/sync rejects CRON_SECRET (401), accepts INTERNAL_API_TOKEN (200)
	if rec := doReq(http.MethodPost, "/api/v1/internal/config/sync", cronTok, `{"sources":[{"source_key":"src_pdrb_sulsel"}]}`); rec.Code != http.StatusUnauthorized {
		t.Fatalf("cron token on config/sync = %d, want 401", rec.Code)
	}
	if rec := doReq(http.MethodPost, "/api/v1/internal/config/sync", adminTok, `{"sources":[{"source_key":"src_pdrb_sulsel"}],"datasets":[{"slug":"pdrb-lu"}],"reason":"PR #13"}`); rec.Code != http.StatusOK {
		t.Fatalf("config/sync = %d, want 200; body=%s", rec.Code, rec.Body.String())
	}

	// 2. mappings/dry-run
	if rec := doReq(http.MethodPost, "/api/v1/internal/mappings/dry-run", adminTok, `{"source_key":"src_pdrb_sulsel"}`); rec.Code != http.StatusOK {
		t.Fatalf("mappings/dry-run = %d, want 200", rec.Code)
	}

	// 3. versions/{id}/diff -> 200 found, 404 missing
	if rec := doReq(http.MethodGet, "/api/v1/internal/versions/ver-002/diff", adminTok, ""); rec.Code != http.StatusOK {
		t.Fatalf("versions/diff found = %d, want 200", rec.Code)
	}
	if rec := doReq(http.MethodGet, "/api/v1/internal/versions/missing/diff", adminTok, ""); rec.Code != http.StatusNotFound {
		t.Fatalf("versions/diff missing = %d, want 404", rec.Code)
	}

	// 4. approve / reject / restore-archive enforce non-empty reason (400) & succeed (200)
	for _, ep := range []string{
		"/api/v1/internal/versions/ver-002/approve",
		"/api/v1/internal/versions/ver-002/reject",
		"/api/v1/internal/versions/ver-002/restore-archive",
	} {
		if rec := doReq(http.MethodPost, ep, adminTok, `{"reason":"  "}`); rec.Code != http.StatusBadRequest {
			t.Fatalf("%s empty reason = %d, want 400", ep, rec.Code)
		}
		if rec := doReq(http.MethodPost, ep, adminTok, `{"reason":"Verifikasi substansi selesai","actor":"ops@bps.go.id"}`); rec.Code != http.StatusOK {
			t.Fatalf("%s valid = %d, want 200; body=%s", ep, rec.Code, rec.Body.String())
		}
	}

	// 5. maintenance/retention rejects INTERNAL_API_TOKEN (401), accepts CRON_SECRET (200)
	if rec := doReq(http.MethodPost, "/api/v1/internal/maintenance/retention", adminTok, `{}`); rec.Code != http.StatusUnauthorized {
		t.Fatalf("admin token on retention = %d, want 401", rec.Code)
	}
	if rec := doReq(http.MethodPost, "/api/v1/internal/maintenance/retention", cronTok, `{}`); rec.Code != http.StatusOK {
		t.Fatalf("cron token on retention = %d, want 200", rec.Code)
	}

	// 6. Verify all 6 mutating actions logged to audit_logs
	actions := make(map[string]bool)
	for _, ev := range audit.snapshot() {
		actions[ev.Action] = true
	}
	for _, want := range []string{
		"config.sync",
		"mapping.dry_run",
		"version.approve",
		"version.reject",
		"version.restore_archive",
		"maintenance.retention",
	} {
		if !actions[want] {
			t.Errorf("missing expected audit action %q; got=%v", want, actions)
		}
	}
}
