package http

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	gosync "sync"
	"testing"
	"time"

	"github.com/xuri/excelize/v2"

	"nerasync-dashboard/services/api/internal/domain"
)

type stubPublicStore struct {
	mu              gosync.RWMutex
	datasets        map[string]PublicDataset
	observations    map[string][]domain.Observation
	classifications map[domain.ClassificationScheme][]PublicClassification
	glossary        []PublicGlossaryTerm
}

func (s *stubPublicStore) ListPublicDatasets(_ context.Context) ([]PublicDataset, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]PublicDataset, 0, len(s.datasets))
	for _, ds := range s.datasets {
		out = append(out, ds)
	}
	return out, nil
}

func (s *stubPublicStore) GetPublicDatasetBySlug(_ context.Context, slug string) (*PublicDataset, bool, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	ds, ok := s.datasets[slug]
	if !ok {
		return nil, false, nil
	}
	copyDS := ds
	return &copyDS, true, nil
}

func (s *stubPublicStore) ListPublicObservations(_ context.Context, slug string, _ string) ([]domain.Observation, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return append([]domain.Observation(nil), s.observations[slug]...), nil
}

func (s *stubPublicStore) ListPublicClassifications(_ context.Context, scheme domain.ClassificationScheme) ([]PublicClassification, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return append([]PublicClassification(nil), s.classifications[scheme]...), nil
}

func (s *stubPublicStore) ListPublicGlossary(_ context.Context) ([]PublicGlossaryTerm, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return append([]PublicGlossaryTerm(nil), s.glossary...), nil
}

type stubAuditLogger struct {
	mu     gosync.Mutex
	events []AuditEvent
}

func (a *stubAuditLogger) Log(_ context.Context, ev AuditEvent) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.events = append(a.events, ev)
}

func (a *stubAuditLogger) snapshot() []AuditEvent {
	a.mu.Lock()
	defer a.mu.Unlock()
	return append([]AuditEvent(nil), a.events...)
}

type stubWebhookDispatcher struct {
	mu         gosync.Mutex
	dispatched []WebhookSyncRequest
	runs       map[string]*WebhookRunStatus
}

func (d *stubWebhookDispatcher) Dispatch(_ context.Context, req WebhookSyncRequest) (string, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.dispatched = append(d.dispatched, req)
	return "run-webhook-001", nil
}

func (d *stubWebhookDispatcher) GetRunStatus(_ context.Context, runID string) (*WebhookRunStatus, bool, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	st, ok := d.runs[runID]
	return st, ok, nil
}

type stubRollbackService struct {
	calls []RollbackRequest
}

func (r *stubRollbackService) RollbackDataset(_ context.Context, slug string, req RollbackRequest) (*RollbackResult, error) {
	r.calls = append(r.calls, req)
	return &RollbackResult{
		DatasetSlug:      slug,
		PreviousVersion:  "ver-002",
		ActivatedVersion: req.TargetVersionID,
		Reason:           req.Reason,
		RolledBackAt:     time.Date(2026, 5, 1, 12, 0, 0, 0, time.UTC),
	}, nil
}

type stubCronService struct {
	calls []CronSyncRequest
}

func (c *stubCronService) TriggerScheduledSync(_ context.Context, req CronSyncRequest) (string, error) {
	c.calls = append(c.calls, req)
	return "cron-run-001", nil
}

func f64(v float64) *float64 { return &v }

func TestPublicNeverLeaksDraftOrEmbargo(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 5, 1, 10, 0, 0, 0, time.UTC)

	store := &stubPublicStore{
		datasets: map[string]PublicDataset{
			"pdrb-public": {
				Slug:                 "pdrb-public",
				Title:                "PDRB Publik Aktif",
				Category:             "pdrb_lu",
				Unit:                 "Miliar Rupiah",
				ClassificationScheme: domain.SchemePDRBLU,
				Visibility:           "public",
				VersionStatus:        "PUBLISHED",
				ActiveVersionID:      "ver-pub-1",
				VersionNumber:        1,
				Checksum:             "abcdef1234567890",
				PublishAt:            now.Add(-time.Hour),
			},
			"ds-staged": {
				Slug: "ds-staged", Title: "Secret Staged", Visibility: "public",
				VersionStatus: "STAGED", ActiveVersionID: "v1", PublishAt: now.Add(-time.Hour),
			},
			"ds-needs-review": {
				Slug: "ds-needs-review", Title: "Secret Review", Visibility: "public",
				VersionStatus: "NEEDS_REVIEW", ActiveVersionID: "v1", PublishAt: now.Add(-time.Hour),
			},
			"ds-rejected": {
				Slug: "ds-rejected", Title: "Secret Rejected", Visibility: "public",
				VersionStatus: "REJECTED", ActiveVersionID: "v1", PublishAt: now.Add(-time.Hour),
			},
			"ds-rolled-back": {
				Slug: "ds-rolled-back", Title: "Secret RolledBack", Visibility: "public",
				VersionStatus: "ROLLED_BACK", ActiveVersionID: "v1", PublishAt: now.Add(-time.Hour),
			},
			"ds-embargo-future": {
				Slug: "ds-embargo-future", Title: "Secret Embargo", Visibility: "public",
				VersionStatus: "SCHEDULED", ActiveVersionID: "v1", PublishAt: now.Add(time.Hour),
			},
			"ds-hidden": {
				Slug: "ds-hidden", Title: "Secret Hidden", Visibility: "hidden",
				VersionStatus: "PUBLISHED", ActiveVersionID: "v1", PublishAt: now.Add(-time.Hour),
			},
		},
		observations: map[string][]domain.Observation{
			"pdrb-public": {
				{
					RegionCode: "7300", Period: domain.Period{Year: 2024, Quarter: 0},
					PriceBasis: domain.PriceBasisADHK, ClassificationScheme: domain.SchemePDRBLU,
					ClassificationCode: "A", Measure: "nilai", Value: f64(120.5),
					FigureStatus: domain.FigureStatusTetap,
				},
				{
					// Tahun 2025 bernilai nil harus diabaikan dari available_periods & payload
					RegionCode: "7300", Period: domain.Period{Year: 2025, Quarter: 0},
					PriceBasis: domain.PriceBasisADHK, ClassificationScheme: domain.SchemePDRBLU,
					ClassificationCode: "A", Measure: "nilai", Value: nil,
				},
			},
		},
		glossary: []PublicGlossaryTerm{
			{Slug: "adhb", Term: "ADHB", Definition: "Atas Dasar Harga Berlaku", IsPublished: true},
			{Slug: "internal-draft", Term: "Secret Term", Definition: "Internal", IsPublished: false},
		},
	}

	router := NewRouterWithDeps(RouterDeps{
		AppEnv:             "production",
		CORSAllowedOrigins: []string{"https://sinergi.bps.go.id"},
		PublicStore:        store,
		Now:                func() time.Time { return now },
	})

	blockedSlugs := []string{
		"ds-staged",
		"ds-needs-review",
		"ds-rejected",
		"ds-rolled-back",
		"ds-embargo-future",
		"ds-hidden",
		"non-existent-slug",
	}

	var baselineProblem ProblemDetails
	for i, slug := range blockedSlugs {
		for _, suffix := range []string{"", "/bundle", "/observations", "/classifications", "/export?format=csv"} {
			req := httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/"+slug+suffix, nil)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)

			if rec.Code != http.StatusNotFound {
				t.Fatalf("GET %s%s = %d, want 404", slug, suffix, rec.Code)
			}
			var prob ProblemDetails
			if err := json.NewDecoder(rec.Body).Decode(&prob); err != nil {
				t.Fatalf("decode problem json for %s%s: %v", slug, suffix, err)
			}
			if !strings.HasSuffix(prob.Type, "/RESOURCE_NOT_FOUND") {
				t.Fatalf("unexpected problem type %q for %s", prob.Type, slug)
			}
			if i == 0 && suffix == "" {
				baselineProblem = prob
			} else if prob.Detail != baselineProblem.Detail || prob.Type != baselineProblem.Type {
				t.Fatalf("anti-enumeration mismatch for %s%s: got %+v, want %+v", slug, suffix, prob, baselineProblem)
			}
		}
	}

	// /summary, /datasets, /glossary tidak boleh membocorkan satu pun dataset non-publik
	for _, endpoint := range []string{
		"/api/v1/public/summary",
		"/api/v1/public/datasets",
		"/api/v1/public/glossary",
	} {
		req := httptest.NewRequest(http.MethodGet, endpoint, nil)
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("GET %s = %d, want 200", endpoint, rec.Code)
		}
		if strings.Contains(rec.Body.String(), "Secret") {
			t.Fatalf("GET %s leaked non-public content: %s", endpoint, rec.Body.String())
		}
	}

	// /search?q=Secret boleh memantulkan echo query, tetapi hasil datasets & glossary wajib kosong
	searchRec := httptest.NewRecorder()
	router.ServeHTTP(searchRec, httptest.NewRequest(http.MethodGet, "/api/v1/public/search?q=Secret", nil))
	if searchRec.Code != http.StatusOK {
		t.Fatalf("GET /search = %d, want 200", searchRec.Code)
	}
	var searchResp PublicSearchResponse
	if err := json.NewDecoder(searchRec.Body).Decode(&searchResp); err != nil {
		t.Fatalf("decode search: %v", err)
	}
	if len(searchResp.Datasets) != 0 || len(searchResp.Glossary) != 0 {
		t.Fatalf("GET /search leaked non-public items: %+v", searchResp)
	}
}

func TestEmbargoTimeBoundary(t *testing.T) {
	t.Parallel()

	publishAt := time.Date(2026, 5, 5, 3, 0, 0, 0, time.UTC) // 11:00 WITA
	currentTime := publishAt.Add(-time.Second)

	store := &stubPublicStore{
		datasets: map[string]PublicDataset{
			"pdrb-embargo": {
				Slug:                 "pdrb-embargo",
				Title:                "PDRB Embargo Q1",
				Visibility:           "public",
				VersionStatus:        "SCHEDULED",
				ActiveVersionID:      "ver-emb-1",
				Checksum:             "1122334455667788",
				PublishAt:            publishAt,
				ClassificationScheme: domain.SchemePDRBLU,
			},
		},
	}

	router := NewRouterWithDeps(RouterDeps{
		AppEnv:      "production",
		PublicStore: store,
		Now:         func() time.Time { return currentTime },
	})

	// 1 detik sebelum embargo -> 404 RESOURCE_NOT_FOUND
	recBefore := httptest.NewRecorder()
	router.ServeHTTP(recBefore, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-embargo/bundle", nil))
	if recBefore.Code != http.StatusNotFound {
		t.Fatalf("1s before embargo = %d, want 404", recBefore.Code)
	}

	// Tepat saat publish_at -> 200 OK
	currentTime = publishAt
	recAt := httptest.NewRecorder()
	router.ServeHTTP(recAt, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-embargo/bundle", nil))
	if recAt.Code != http.StatusOK {
		t.Fatalf("at publish_at = %d, want 200", recAt.Code)
	}
}

func TestPublicBundleETagCacheAndExportSanitization(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 5, 1, 10, 0, 0, 0, time.UTC)
	store := &stubPublicStore{
		datasets: map[string]PublicDataset{
			"pdrb-lu": {
				Slug:                 "pdrb-lu",
				Title:                "PDRB Lapangan Usaha",
				Unit:                 "Miliar Rupiah",
				SourceNote:           "=HYPERLINK(\"http://evil\")",
				ClassificationScheme: domain.SchemePDRBLU,
				Visibility:           "public",
				VersionStatus:        "PUBLISHED",
				ActiveVersionID:      "ver-1",
				VersionNumber:        1,
				Checksum:             "aaaa111122223333",
				PublishAt:            now.Add(-time.Hour),
			},
		},
		classifications: map[domain.ClassificationScheme][]PublicClassification{
			domain.SchemePDRBLU: {
				{Scheme: domain.SchemePDRBLU, Code: "A", Name: "=CMD|' /C calc'!A0", SortOrder: 1},
				{Scheme: domain.SchemePDRBLU, Code: "PI", Name: "Perubahan Inventori", SortOrder: 2},
			},
		},
		observations: map[string][]domain.Observation{
			"pdrb-lu": {
				{
					RegionCode: "7300", Period: domain.Period{Year: 2024, Quarter: 0},
					PriceBasis: domain.PriceBasisADHK, ClassificationScheme: domain.SchemePDRBLU,
					ClassificationCode: "A", Measure: "nilai", Value: f64(150.25),
					FigureStatus: domain.FigureStatusTetap,
				},
				{
					RegionCode: "7300", Period: domain.Period{Year: 2024, Quarter: 0},
					PriceBasis: domain.PriceBasisADHK, ClassificationScheme: domain.SchemePDRBLU,
					ClassificationCode: "PI", Measure: "nilai", Value: f64(-1.20),
					FigureStatus: domain.FigureStatusTetap,
				},
				{
					// Tahun 2025 kosong tidak boleh tampil di available_periods
					RegionCode: "7300", Period: domain.Period{Year: 2025, Quarter: 0},
					PriceBasis: domain.PriceBasisADHK, ClassificationScheme: domain.SchemePDRBLU,
					ClassificationCode: "A", Measure: "nilai", Value: nil,
				},
			},
		},
	}

	cache, err := NewPublicCache(32, 15*time.Minute, func() time.Time { return now })
	if err != nil {
		t.Fatalf("NewPublicCache: %v", err)
	}

	router := NewRouterWithDeps(RouterDeps{
		AppEnv:                "production",
		PublicStore:           store,
		PublicCache:           cache,
		Now:                   func() time.Time { return now },
		ExportRateLimitPerMin: 2,
	})

	// 1st GET bundle -> MISS + ETag + available_periods hanya [2024]
	rec1 := httptest.NewRecorder()
	router.ServeHTTP(rec1, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/bundle", nil))
	if rec1.Code != http.StatusOK {
		t.Fatalf("bundle 1st status = %d, want 200", rec1.Code)
	}
	if rec1.Header().Get("X-Cache") != "MISS" {
		t.Fatalf("1st X-Cache = %q, want MISS", rec1.Header().Get("X-Cache"))
	}
	etag1 := rec1.Header().Get("ETag")
	if etag1 == "" {
		t.Fatal("expected ETag header")
	}

	var bundle PublicBundleResponse
	if err := json.NewDecoder(rec1.Body).Decode(&bundle); err != nil {
		t.Fatalf("decode bundle: %v", err)
	}
	if len(bundle.AvailablePeriods) != 1 || bundle.AvailablePeriods[0].Year != 2024 {
		t.Fatalf("AvailablePeriods = %+v, want only [2024]", bundle.AvailablePeriods)
	}

	// 2nd GET bundle -> HIT
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/bundle", nil))
	if rec2.Header().Get("X-Cache") != "HIT" {
		t.Fatalf("2nd X-Cache = %q, want HIT", rec2.Header().Get("X-Cache"))
	}

	// GET with If-None-Match -> 304 Not Modified
	req304 := httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/bundle", nil)
	req304.Header.Set("If-None-Match", etag1)
	rec304 := httptest.NewRecorder()
	router.ServeHTTP(rec304, req304)
	if rec304.Code != http.StatusNotModified {
		t.Fatalf("If-None-Match status = %d, want 304", rec304.Code)
	}

	// Naikkan active_version_id -> cache langsung MISS dan ETag berubah (zero stale read!)
	store.mu.Lock()
	ds := store.datasets["pdrb-lu"]
	ds.ActiveVersionID = "ver-2"
	ds.Checksum = "bbbb999988887777"
	store.datasets["pdrb-lu"] = ds
	store.mu.Unlock()

	rec3 := httptest.NewRecorder()
	router.ServeHTTP(rec3, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/bundle", nil))
	if rec3.Header().Get("X-Cache") != "MISS" {
		t.Fatalf("after version bump X-Cache = %q, want MISS", rec3.Header().Get("X-Cache"))
	}
	if rec3.Header().Get("ETag") == etag1 {
		t.Fatalf("expected ETag to change on new version")
	}

	// Export CSV -> sanitasi formula injection (=CMD..., =HYPERLINK...) tapi pertahankan -1.2
	reqCSV := httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/export?format=csv", nil)
	reqCSV.RemoteAddr = "198.51.100.20:1234"
	recCSV := httptest.NewRecorder()
	router.ServeHTTP(recCSV, reqCSV)
	if recCSV.Code != http.StatusOK {
		t.Fatalf("CSV export status = %d, want 200", recCSV.Code)
	}
	rows, err := csv.NewReader(bytes.NewReader(recCSV.Body.Bytes())).ReadAll()
	if err != nil {
		t.Fatalf("parse exported CSV: %v", err)
	}
	if len(rows) != 3 {
		t.Fatalf("CSV rows = %d, want 3 (header + 2 data)", len(rows))
	}
	if !strings.HasPrefix(rows[1][5], "'=CMD") {
		t.Fatalf("CSV classification_name not sanitized: %q", rows[1][5])
	}
	if !strings.HasPrefix(rows[1][10], "'=HYPERLINK") {
		t.Fatalf("CSV source_note not sanitized: %q", rows[1][10])
	}
	if rows[2][7] != "-1.2" {
		t.Fatalf("negative numeric value corrupted: got %q, want -1.2", rows[2][7])
	}

	// Export XLSX -> valid workbook dan sel formula tersanitasi
	reqXLSX := httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/export?format=xlsx", nil)
	reqXLSX.RemoteAddr = "198.51.100.20:1234"
	recXLSX := httptest.NewRecorder()
	router.ServeHTTP(recXLSX, reqXLSX)
	if recXLSX.Code != http.StatusOK {
		t.Fatalf("XLSX export status = %d, want 200", recXLSX.Code)
	}
	xf, err := excelize.OpenReader(bytes.NewReader(recXLSX.Body.Bytes()))
	if err != nil {
		t.Fatalf("open exported XLSX: %v", err)
	}
	defer func() { _ = xf.Close() }()
	cellF2, err := xf.GetCellValue("Data", "F2")
	if err != nil {
		t.Fatalf("read F2: %v", err)
	}
	if !strings.HasPrefix(cellF2, "'=CMD") {
		t.Fatalf("XLSX cell F2 not sanitized: %q", cellF2)
	}

	// 3rd export dari IP yang sama -> terkena rate limit 429
	req429 := httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/export?format=csv", nil)
	req429.RemoteAddr = "198.51.100.20:1234"
	rec429 := httptest.NewRecorder()
	router.ServeHTTP(rec429, req429)
	if rec429.Code != http.StatusTooManyRequests {
		t.Fatalf("3rd export status = %d, want 429", rec429.Code)
	}
}

func TestWebhookSecurityGuards(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 5, 1, 10, 0, 0, 0, time.UTC)
	tsValid := strconv.FormatInt(now.Unix(), 10)
	tsStale := strconv.FormatInt(now.Add(-301*time.Second).Unix(), 10)
	signingKey := t.Name() + "-hmac-key"

	issues := make([]WebhookRunIssue, 60)
	for i := range issues {
		issues[i] = WebhookRunIssue{RuleCode: "CELL_ERROR", Message: fmt.Sprintf("issue %d", i)}
	}

	dispatcher := &stubWebhookDispatcher{
		runs: map[string]*WebhookRunStatus{
			"run-webhook-001": {
				RunID:      "run-webhook-001",
				SourceKey:  "src_pdrb_lu",
				Status:     "FAILED_VALIDATION",
				IssueCount: 60,
				Issues:     issues,
				UpdatedAt:  now,
			},
		},
	}
	audit := &stubAuditLogger{}

	router := NewRouterWithDeps(RouterDeps{
		AppEnv: "production",
		Now:    func() time.Time { return now },
		Webhook: WebhookConfig{
			Secrets:         []string{signingKey},
			ReleaseOfficers: []string{"pj.neraca@bps.go.id"},
			Dispatcher:      dispatcher,
			Audit:           audit,
		},
	})

	sendWebhook := func(body []byte, ts string, nonce string, sig string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/webhooks/gsheets", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if ts != "" {
			req.Header.Set("X-Sinergi-Timestamp", ts)
		}
		if nonce != "" {
			req.Header.Set("X-Sinergi-Nonce", nonce)
		}
		if sig != "" {
			req.Header.Set("X-Sinergi-Signature", sig)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	validBody := []byte(`{"source_key":"src_pdrb_lu","event":"publish","actor_email":"PJ.Neraca@bps.go.id"}`)

	// 1. Bad HMAC -> 401
	if rec := sendWebhook(validBody, tsValid, "nonce-1", "sha256=deadbeef"); rec.Code != http.StatusUnauthorized {
		t.Fatalf("bad HMAC = %d, want 401", rec.Code)
	}

	// 2. Stale timestamp (> 300s) -> 401
	staleSig := SignWebhookPayload(signingKey, tsStale, "nonce-2", validBody)
	if rec := sendWebhook(validBody, tsStale, "nonce-2", staleSig); rec.Code != http.StatusUnauthorized {
		t.Fatalf("stale ts = %d, want 401", rec.Code)
	}

	// 3. Oversized payload (> 16 KB) -> 413
	bigBody := bytes.Repeat([]byte("A"), int(DefaultWebhookMaxBodyBytes)+128)
	bigSig := SignWebhookPayload(signingKey, tsValid, "nonce-big", bigBody)
	if rec := sendWebhook(bigBody, tsValid, "nonce-big", bigSig); rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized body = %d, want 413", rec.Code)
	}

	// 4. Non-PJ publish -> 403 FORBIDDEN_ACTOR
	nonPJBody := []byte(`{"source_key":"src_pdrb_lu","event":"publish","actor_email":"penyusun@bps.go.id"}`)
	nonPJSig := SignWebhookPayload(signingKey, tsValid, "nonce-nonpj", nonPJBody)
	if rec := sendWebhook(nonPJBody, tsValid, "nonce-nonpj", nonPJSig); rec.Code != http.StatusForbidden {
		t.Fatalf("non-PJ publish = %d, want 403", rec.Code)
	}

	// 5. Valid publish -> 202 Accepted
	goodSig := SignWebhookPayload(signingKey, tsValid, "nonce-good", validBody)
	if rec := sendWebhook(validBody, tsValid, "nonce-good", goodSig); rec.Code != http.StatusAccepted {
		t.Fatalf("valid publish = %d, want 202; body=%s", rec.Code, rec.Body.String())
	}

	// 6. Replay same nonce -> 401 REPLAY_NONCE
	if rec := sendWebhook(validBody, tsValid, "nonce-good", goodSig); rec.Code != http.StatusUnauthorized {
		t.Fatalf("replay nonce = %d, want 401", rec.Code)
	}

	// 7. Run status polling with valid HMAC caps issues at 50
	pollReq := httptest.NewRequest(http.MethodGet, "/api/v1/webhooks/gsheets/runs/run-webhook-001", nil)
	pollReq.Header.Set("X-Sinergi-Timestamp", tsValid)
	pollReq.Header.Set("X-Sinergi-Signature", SignRunStatusRequest(signingKey, "run-webhook-001", tsValid))
	pollRec := httptest.NewRecorder()
	router.ServeHTTP(pollRec, pollReq)
	if pollRec.Code != http.StatusOK {
		t.Fatalf("run status = %d, want 200", pollRec.Code)
	}
	var st WebhookRunStatus
	if err := json.NewDecoder(pollRec.Body).Decode(&st); err != nil {
		t.Fatalf("decode status: %v", err)
	}
	if len(st.Issues) != MaxWebhookRunIssues {
		t.Fatalf("issues capped len = %d, want %d", len(st.Issues), MaxWebhookRunIssues)
	}
}

func TestInternalBearerAuthAndLifecycle(t *testing.T) {
	t.Parallel()

	now := time.Date(2026, 5, 1, 10, 0, 0, 0, time.UTC)
	activeTokens := []string{"internal-token-v1"}
	const cronSecret = "cron-secret-only-xyz"

	audit := &stubAuditLogger{}
	rbSvc := &stubRollbackService{}
	cronSvc := &stubCronService{}

	router := NewRouterWithDeps(RouterDeps{
		AppEnv: "production",
		Now:    func() time.Time { return now },
		Internal: InternalConfig{
			InternalTokenProvider: func() []string { return activeTokens },
			CronSecrets:           []string{cronSecret},
			Rollback:              rbSvc,
			Cron:                  cronSvc,
			Audit:                 audit,
		},
	})

	doPost := func(path string, token string, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	// 1. Missing token -> 401
	if rec := doPost("/api/v1/internal/datasets/pdrb-lu/rollback", "", `{"target_version_id":"v1","reason":"fix"}`); rec.Code != http.StatusUnauthorized {
		t.Fatalf("missing token = %d, want 401", rec.Code)
	}

	// 2. Wrong token (CRON_SECRET dipakai untuk /rollback) -> 401
	if rec := doPost("/api/v1/internal/datasets/pdrb-lu/rollback", cronSecret, `{"target_version_id":"v1","reason":"fix"}`); rec.Code != http.StatusUnauthorized {
		t.Fatalf("cron secret on rollback = %d, want 401", rec.Code)
	}

	// 3. Rollback tanpa reason -> 400 REASON_REQUIRED
	if rec := doPost("/api/v1/internal/datasets/pdrb-lu/rollback", "internal-token-v1", `{"target_version_id":"ver-001","reason":"   "}`); rec.Code != http.StatusBadRequest {
		t.Fatalf("empty reason = %d, want 400", rec.Code)
	}

	// 4. Valid rollback -> 200 OK + audit_logs
	if rec := doPost("/api/v1/internal/datasets/pdrb-lu/rollback", "internal-token-v1", `{"target_version_id":"ver-001","reason":"Koreksi angka Q1","actor":"ops@bps.go.id"}`); rec.Code != http.StatusOK {
		t.Fatalf("valid rollback = %d, want 200; body=%s", rec.Code, rec.Body.String())
	}

	// 5. Cron sync with CRON_SECRET -> 202 Accepted (tapi INTERNAL_API_TOKEN ditolak di cron)
	if rec := doPost("/api/v1/internal/cron/sync", "internal-token-v1", `{"source_key":"src_pdrb_lu"}`); rec.Code != http.StatusUnauthorized {
		t.Fatalf("internal token on cron = %d, want 401", rec.Code)
	}
	if rec := doPost("/api/v1/internal/cron/sync", cronSecret, `{"source_key":"src_pdrb_lu"}`); rec.Code != http.StatusAccepted {
		t.Fatalf("cron secret on cron = %d, want 202", rec.Code)
	}

	// 6. Rotasi token: cabut v1, aktifkan v2 -> v1 langsung 401, v2 -> 200
	activeTokens = []string{"internal-token-v2"}
	if rec := doPost("/api/v1/internal/datasets/pdrb-lu/rollback", "internal-token-v1", `{"target_version_id":"ver-001","reason":"test rotasi"}`); rec.Code != http.StatusUnauthorized {
		t.Fatalf("revoked v1 token = %d, want 401", rec.Code)
	}
	if rec := doPost("/api/v1/internal/datasets/pdrb-lu/rollback", "internal-token-v2", `{"target_version_id":"ver-001","reason":"rotasi sukses"}`); rec.Code != http.StatusOK {
		t.Fatalf("new v2 token = %d, want 200", rec.Code)
	}

	// Verifikasi audit log tidak pernah membocorkan nilai token mentah
	events := audit.snapshot()
	if len(events) == 0 {
		t.Fatal("expected audit events to be recorded")
	}
	rawAudit, _ := json.Marshal(events)
	for _, secret := range []string{"internal-token-v1", "internal-token-v2", cronSecret} {
		if strings.Contains(string(rawAudit), secret) {
			t.Fatalf("audit log leaked raw secret %q", secret)
		}
	}
}

func TestPublicEndpointsFiltersCacheTTLAndErrorPaths(t *testing.T) {
	t.Parallel()

	currentNow := time.Date(2026, 5, 1, 10, 0, 0, 0, time.UTC)
	store := &stubPublicStore{
		datasets: map[string]PublicDataset{
			"pdrb-lu": {
				Slug:                 "pdrb-lu",
				Title:                "PDRB Lapangan Usaha SulSel",
				Description:          "Indikator ekonomi regional",
				Category:             "pdrb_lu",
				Unit:                 "Miliar Rupiah",
				ClassificationScheme: domain.SchemePDRBLU,
				Visibility:           "public",
				VersionStatus:        "PUBLISHED",
				ActiveVersionID:      "ver-1",
				VersionNumber:        1,
				Checksum:             "1234567890abcdef",
				PublishAt:            currentNow.Add(-time.Hour),
			},
		},
		classifications: map[domain.ClassificationScheme][]PublicClassification{
			domain.SchemePDRBLU: {
				{Scheme: domain.SchemePDRBLU, Code: "A", Name: "Pertanian", SortOrder: 1},
			},
		},
		observations: map[string][]domain.Observation{
			"pdrb-lu": {
				{
					RegionCode: "7300", Period: domain.Period{Year: 2024, Quarter: 1},
					PriceBasis: domain.PriceBasisADHK, ClassificationScheme: domain.SchemePDRBLU,
					ClassificationCode: "A", Measure: "nilai", Value: f64(100.0),
					FigureStatus: domain.FigureStatusTetap,
				},
				{
					RegionCode: "7300", Period: domain.Period{Year: 2025, Quarter: 1},
					PriceBasis: domain.PriceBasisADHB, ClassificationScheme: domain.SchemePDRBLU,
					ClassificationCode: "A", Measure: "nilai", Value: f64(110.0),
					FigureStatus: domain.FigureStatusSementara,
				},
			},
		},
		glossary: []PublicGlossaryTerm{
			{Slug: "adhb", Term: "ADHB", Definition: "Atas Dasar Harga Berlaku", Category: "konsep", IsPublished: true},
		},
	}

	cache, err := NewPublicCache(8, time.Minute, func() time.Time { return currentNow })
	if err != nil {
		t.Fatalf("NewPublicCache: %v", err)
	}

	router := NewRouterWithDeps(RouterDeps{
		AppEnv:      "production",
		PublicStore: store,
		PublicCache: cache,
		Now:         func() time.Time { return currentNow },
	})

	// 1. Dataset detail + 304
	recDS := httptest.NewRecorder()
	router.ServeHTTP(recDS, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu", nil))
	if recDS.Code != http.StatusOK {
		t.Fatalf("GET dataset = %d, want 200", recDS.Code)
	}
	req304 := httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu", nil)
	req304.Header.Set("If-None-Match", "W/"+recDS.Header().Get("ETag"))
	rec304 := httptest.NewRecorder()
	router.ServeHTTP(rec304, req304)
	if rec304.Code != http.StatusNotModified {
		t.Fatalf("GET dataset If-None-Match = %d, want 304", rec304.Code)
	}

	// 2. List datasets with category & query filter
	recList := httptest.NewRecorder()
	router.ServeHTTP(recList, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets?category=pdrb_lu&q=SulSel", nil))
	if recList.Code != http.StatusOK || !strings.Contains(recList.Body.String(), "pdrb-lu") {
		t.Fatalf("GET datasets filtered = %d body=%s", recList.Code, recList.Body.String())
	}

	// 3. Observations with filters + invalid query param -> 400
	recObs := httptest.NewRecorder()
	router.ServeHTTP(recObs, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/observations?region_code=7300&price_basis=ADHK&measure=nilai&classification_code=A&year=2024&quarter=1&limit=10&offset=0", nil))
	if recObs.Code != http.StatusOK {
		t.Fatalf("GET observations = %d, want 200", recObs.Code)
	}
	var obsResp PublicObservationsResponse
	if err := json.NewDecoder(recObs.Body).Decode(&obsResp); err != nil {
		t.Fatalf("decode obsResp: %v", err)
	}
	if obsResp.Total != 1 {
		t.Fatalf("filtered obs total = %d, want 1", obsResp.Total)
	}

	for _, badQuery := range []string{"year=abc", "quarter=9", "limit=99999", "offset=-1"} {
		recBad := httptest.NewRecorder()
		router.ServeHTTP(recBad, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/observations?"+badQuery, nil))
		if recBad.Code != http.StatusBadRequest {
			t.Fatalf("bad query %q = %d, want 400", badQuery, recBad.Code)
		}
	}

	// 4. Classifications + Search match + Export invalid format -> 400
	recCls := httptest.NewRecorder()
	router.ServeHTTP(recCls, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/classifications", nil))
	if recCls.Code != http.StatusOK || !strings.Contains(recCls.Body.String(), "Pertanian") {
		t.Fatalf("GET classifications = %d", recCls.Code)
	}

	recSearch := httptest.NewRecorder()
	router.ServeHTTP(recSearch, httptest.NewRequest(http.MethodGet, "/api/v1/public/search?q=ADHB", nil))
	if recSearch.Code != http.StatusOK || !strings.Contains(recSearch.Body.String(), "Atas Dasar Harga Berlaku") {
		t.Fatalf("GET search match = %d body=%s", recSearch.Code, recSearch.Body.String())
	}

	recBadFmt := httptest.NewRecorder()
	router.ServeHTTP(recBadFmt, httptest.NewRequest(http.MethodGet, "/api/v1/public/datasets/pdrb-lu/export?format=pdf", nil))
	if recBadFmt.Code != http.StatusBadRequest {
		t.Fatalf("export format=pdf = %d, want 400", recBadFmt.Code)
	}

	// 5. PublicCache TTL expiry and Purge
	cache.Set("k1", []byte("payload"), `"e1"`)
	if _, _, ok := cache.Get("k1"); !ok {
		t.Fatal("expected cache hit before TTL")
	}
	currentNow = currentNow.Add(2 * time.Minute)
	if _, _, ok := cache.Get("k1"); ok {
		t.Fatal("expected cache miss after TTL expiry")
	}
	cache.Set("k2", []byte("payload2"), `"e2"`)
	cache.Purge()
	if _, _, ok := cache.Get("k2"); ok {
		t.Fatal("expected cache miss after Purge")
	}
}
