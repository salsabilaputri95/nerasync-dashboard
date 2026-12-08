package http

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

const (
	// DefaultWebhookMaxBodyBytes adalah batas ukuran payload webhook (16 KB) sesuai ROLES_PERMISSIONS.md §3.2.
	DefaultWebhookMaxBodyBytes int64 = 16 * 1024
	// DefaultWebhookTimestampWindow adalah toleransi waktu tanda tangan HMAC (±300 detik).
	DefaultWebhookTimestampWindow = 300 * time.Second
	// DefaultWebhookNonceTTL adalah masa simpan nonce anti-replay (10 menit).
	DefaultWebhookNonceTTL = 10 * time.Minute
	// MaxWebhookRunIssues adalah batas maksimum isu validasi yang dikembalikan ke Apps Script Sidebar.
	MaxWebhookRunIssues = 50
)

// AuditEvent merepresentasikan satu catatan audit keamanan atau operasi internal.
// PENTING: jangan pernah menyimpan token mentah, secret, atau kredensial di dalam AuditEvent.
type AuditEvent struct {
	Action    string    `json:"action"`
	Actor     string    `json:"actor"`
	Resource  string    `json:"resource,omitempty"`
	Reason    string    `json:"reason,omitempty"`
	IP        string    `json:"ip,omitempty"`
	Path      string    `json:"path,omitempty"`
	RequestID string    `json:"request_id,omitempty"`
	Timestamp time.Time `json:"timestamp"`
}

// AuditLogger mencatat peristiwa keamanan dan operasi internal secara append-only.
type AuditLogger interface {
	Log(ctx context.Context, event AuditEvent)
}

// NonceStore menyimpan nonce webhook yang sudah terpakai untuk mencegah replay attack.
type NonceStore struct {
	mu    sync.Mutex
	seen  map[string]time.Time
	ttl   time.Duration
	nowFn func() time.Time
}

// NewNonceStore membuat NonceStore in-memory dengan TTL default 10 menit.
func NewNonceStore(ttl time.Duration, nowFn func() time.Time) *NonceStore {
	if ttl <= 0 {
		ttl = DefaultWebhookNonceTTL
	}
	if nowFn == nil {
		nowFn = time.Now
	}
	return &NonceStore{
		seen:  make(map[string]time.Time),
		ttl:   ttl,
		nowFn: nowFn,
	}
}

// UseOnce mengembalikan true jika nonce belum pernah dipakai dalam jendela TTL;
// mengembalikan false jika merupakan replay.
func (s *NonceStore) UseOnce(nonce string) bool {
	now := s.nowFn().UTC()

	s.mu.Lock()
	defer s.mu.Unlock()

	for k, exp := range s.seen {
		if !now.Before(exp) {
			delete(s.seen, k)
		}
	}

	if exp, exists := s.seen[nonce]; exists && now.Before(exp) {
		return false
	}
	s.seen[nonce] = now.Add(s.ttl)
	return true
}

// WebhookSyncRequest adalah payload JSON yang dikirim oleh Google Apps Script (SVC-01).
type WebhookSyncRequest struct {
	SourceKey     string     `json:"source_key"`
	Event         string     `json:"event"` // "validate" | "publish"
	ActorEmail    string     `json:"actor_email"`
	SpreadsheetID string     `json:"spreadsheet_id,omitempty"`
	PublishAt     *time.Time `json:"publish_at,omitempty"`
}

// WebhookRunIssue adalah ringkasan isu validasi yang dikembalikan ke Apps Script Sidebar.
type WebhookRunIssue struct {
	RuleCode   string `json:"rule_code"`
	Severity   string `json:"severity"`
	SheetName  string `json:"sheet_name,omitempty"`
	CellCoord  string `json:"cell_coord,omitempty"`
	Message    string `json:"message"`
	Suggestion string `json:"suggestion,omitempty"`
}

// WebhookRunStatus adalah status eksekusi sync run untuk polling Apps Script.
type WebhookRunStatus struct {
	RunID      string            `json:"sync_run_id"`
	SourceKey  string            `json:"source_key"`
	Status     string            `json:"status"`
	IssueCount int               `json:"issue_count"`
	Issues     []WebhookRunIssue `json:"issues"`
	UpdatedAt  time.Time         `json:"updated_at"`
}

// WebhookSyncDispatcher memicu sinkronisasi latar belakang dan membaca status run.
type WebhookSyncDispatcher interface {
	Dispatch(ctx context.Context, req WebhookSyncRequest) (string, error)
	GetRunStatus(ctx context.Context, runID string) (*WebhookRunStatus, bool, error)
}

// WebhookConfig menyimpan konfigurasi PEP-2 (Webhook Google Sheets).
type WebhookConfig struct {
	Secrets         []string
	ReleaseOfficers []string
	MaxBodyBytes    int64
	TimestampWindow time.Duration
	NonceStore      *NonceStore
	Dispatcher      WebhookSyncDispatcher
	Audit           AuditLogger
}

// RollbackRequest adalah payload mutasi rollback internal.
type RollbackRequest struct {
	TargetVersionID string `json:"target_version_id"`
	Reason          string `json:"reason"`
	Actor           string `json:"actor,omitempty"`
}

// RollbackResult adalah hasil rollback dataset.
type RollbackResult struct {
	DatasetSlug      string    `json:"dataset_slug"`
	PreviousVersion  string    `json:"previous_version_id"`
	ActivatedVersion string    `json:"activated_version_id"`
	Reason           string    `json:"reason"`
	RolledBackAt     time.Time `json:"rolled_back_at"`
}

// RollbackService mengeksekusi rollback versi aktif dataset.
type RollbackService interface {
	RollbackDataset(ctx context.Context, slug string, req RollbackRequest) (*RollbackResult, error)
}

// CronSyncRequest adalah payload pemicu cron sync dari GitHub Actions (SVC-03).
type CronSyncRequest struct {
	SourceKey string `json:"source_key,omitempty"`
	Mode      string `json:"mode,omitempty"`
}

// CronSyncService mengeksekusi jadwal sinkronisasi berkala.
type CronSyncService interface {
	TriggerScheduledSync(ctx context.Context, req CronSyncRequest) (string, error)
}

// InternalConfig menyimpan konfigurasi PEP-3 (Admin Internal & Cron).
type InternalConfig struct {
	InternalTokens        []string
	InternalTokenProvider func() []string
	CronSecrets           []string
	CronSecretProvider    func() []string
	Rollback              RollbackService
	Cron                  CronSyncService
	Ops                   InternalOpsService
	Maintenance           MaintenanceService
	Audit                 AuditLogger
}

// SignWebhookPayload menghasilkan header X-Sinergi-Signature kanonik ("sha256=<hex>").
func SignWebhookPayload(secret string, timestamp string, nonce string, body []byte) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(timestamp))
	_, _ = mac.Write([]byte("."))
	_, _ = mac.Write([]byte(nonce))
	_, _ = mac.Write([]byte("."))
	_, _ = mac.Write(body)
	return "sha256=" + hex.EncodeToString(mac.Sum(nil))
}

// SignRunStatusRequest menghasilkan header X-Sinergi-Signature untuk polling run ("{id}:{ts}").
func SignRunStatusRequest(secret string, runID string, timestamp string) string {
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(runID))
	_, _ = mac.Write([]byte(":"))
	_, _ = mac.Write([]byte(timestamp))
	return "sha256=" + hex.EncodeToString(mac.Sum(nil))
}

type webhookHandlers struct {
	cfg   WebhookConfig
	nonce *NonceStore
	now   func() time.Time
}

func newWebhookHandlers(cfg WebhookConfig, now func() time.Time) *webhookHandlers {
	if now == nil {
		now = time.Now
	}
	if cfg.MaxBodyBytes <= 0 {
		cfg.MaxBodyBytes = DefaultWebhookMaxBodyBytes
	}
	if cfg.TimestampWindow <= 0 {
		cfg.TimestampWindow = DefaultWebhookTimestampWindow
	}
	ns := cfg.NonceStore
	if ns == nil {
		ns = NewNonceStore(DefaultWebhookNonceTTL, now)
	}
	return &webhookHandlers{
		cfg:   cfg,
		nonce: ns,
		now:   now,
	}
}

func (h *webhookHandlers) handleGSheetsWebhook(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetReqID(r.Context())

	r.Body = http.MaxBytesReader(w, r.Body, h.cfg.MaxBodyBytes)
	body, err := io.ReadAll(r.Body)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			WriteProblemJSON(w, r, http.StatusRequestEntityTooLarge, "PAYLOAD_TOO_LARGE", "Ukuran payload webhook melebihi batas 16 KB.", reqID)
			return
		}
		WriteProblemJSON(w, r, http.StatusBadRequest, "INVALID_BODY", "Gagal membaca body permintaan.", reqID)
		return
	}

	tsHeader := strings.TrimSpace(r.Header.Get("X-Sinergi-Timestamp"))
	nonceHeader := strings.TrimSpace(r.Header.Get("X-Sinergi-Nonce"))
	sigHeader := strings.TrimSpace(r.Header.Get("X-Sinergi-Signature"))

	if !h.isValidTimestamp(tsHeader) {
		h.logAudit(r, "security.webhook_invalid_timestamp", "webhook", "")
		WriteProblemJSON(w, r, http.StatusUnauthorized, "INVALID_TIMESTAMP", "Timestamp webhook tidak valid atau di luar jendela 300 detik.", reqID)
		return
	}

	if nonceHeader == "" {
		h.logAudit(r, "security.webhook_missing_nonce", "webhook", "")
		WriteProblemJSON(w, r, http.StatusUnauthorized, "MISSING_NONCE", "Header X-Sinergi-Nonce wajib disertakan.", reqID)
		return
	}

	if !verifyWebhookHMAC(h.cfg.Secrets, tsHeader, nonceHeader, body, sigHeader) {
		h.logAudit(r, "security.webhook_invalid_signature", "webhook", "")
		WriteProblemJSON(w, r, http.StatusUnauthorized, "INVALID_SIGNATURE", "Tanda tangan HMAC webhook tidak valid.", reqID)
		return
	}

	if !h.nonce.UseOnce(nonceHeader) {
		h.logAudit(r, "security.webhook_replay_nonce", "webhook", "")
		WriteProblemJSON(w, r, http.StatusUnauthorized, "REPLAY_NONCE", "Nonce webhook sudah pernah digunakan.", reqID)
		return
	}

	var payload WebhookSyncRequest
	if err := json.Unmarshal(body, &payload); err != nil {
		WriteProblemJSON(w, r, http.StatusBadRequest, "INVALID_PAYLOAD", "Format JSON payload webhook tidak valid.", reqID)
		return
	}

	payload.SourceKey = strings.TrimSpace(payload.SourceKey)
	payload.Event = strings.ToLower(strings.TrimSpace(payload.Event))
	payload.ActorEmail = strings.TrimSpace(payload.ActorEmail)

	if payload.SourceKey == "" || (payload.Event != "validate" && payload.Event != "publish") {
		WriteProblemJSON(w, r, http.StatusBadRequest, "INVALID_PAYLOAD", "Field source_key dan event (validate|publish) wajib valid.", reqID)
		return
	}

	if payload.Event == "publish" && !isAllowedReleaseOfficer(payload.ActorEmail, h.cfg.ReleaseOfficers) {
		h.logAudit(r, "security.forbidden_actor", payload.ActorEmail, payload.SourceKey)
		WriteProblemJSON(
			w,
			r,
			http.StatusForbidden,
			"FORBIDDEN_ACTOR",
			"Aktor tidak terdaftar dalam daftar release_officers untuk publikasi.",
			reqID,
		)
		return
	}

	if h.cfg.Dispatcher == nil {
		WriteProblemJSON(w, r, http.StatusServiceUnavailable, "DISPATCHER_UNAVAILABLE", "Layanan sinkronisasi belum terkonfigurasi.", reqID)
		return
	}

	runID, err := h.cfg.Dispatcher.Dispatch(r.Context(), payload)
	if err != nil {
		WriteProblemJSON(w, r, http.StatusInternalServerError, "DISPATCH_FAILED", "Gagal mengantrekan proses sinkronisasi.", reqID)
		return
	}

	h.logAudit(r, "webhook.accepted", payload.ActorEmail, payload.SourceKey)
	WriteJSON(w, http.StatusAccepted, map[string]any{
		"sync_run_id": runID,
		"source_key":  payload.SourceKey,
		"event":       payload.Event,
		"status":      "QUEUED",
	})
}

func (h *webhookHandlers) handleGetRunStatus(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetReqID(r.Context())
	runID := strings.TrimSpace(chi.URLParam(r, "id"))
	tsHeader := strings.TrimSpace(r.Header.Get("X-Sinergi-Timestamp"))
	sigHeader := strings.TrimSpace(r.Header.Get("X-Sinergi-Signature"))

	if !h.isValidTimestamp(tsHeader) {
		h.logAudit(r, "security.webhook_invalid_timestamp", "webhook", runID)
		WriteProblemJSON(w, r, http.StatusUnauthorized, "INVALID_TIMESTAMP", "Timestamp polling tidak valid.", reqID)
		return
	}

	if !verifyRunStatusHMAC(h.cfg.Secrets, runID, tsHeader, sigHeader) {
		h.logAudit(r, "security.webhook_invalid_signature", "webhook", runID)
		WriteProblemJSON(w, r, http.StatusUnauthorized, "INVALID_SIGNATURE", "Tanda tangan polling run tidak valid.", reqID)
		return
	}

	if h.cfg.Dispatcher == nil {
		writeUniformNotFound(w, r)
		return
	}

	status, found, err := h.cfg.Dispatcher.GetRunStatus(r.Context(), runID)
	if err != nil {
		WriteProblemJSON(w, r, http.StatusServiceUnavailable, "SERVICE_UNAVAILABLE", "Gagal membaca status sinkronisasi.", reqID)
		return
	}
	if !found || status == nil {
		writeUniformNotFound(w, r)
		return
	}

	resp := *status
	if len(resp.Issues) > MaxWebhookRunIssues {
		resp.Issues = resp.Issues[:MaxWebhookRunIssues]
	}

	w.Header().Set("Cache-Control", "no-store")
	WriteJSON(w, http.StatusOK, resp)
}

func (h *webhookHandlers) isValidTimestamp(tsHeader string) bool {
	if tsHeader == "" {
		return false
	}
	sec, err := strconv.ParseInt(tsHeader, 10, 64)
	if err != nil {
		return false
	}
	ts := time.Unix(sec, 0).UTC()
	diff := h.now().UTC().Sub(ts)
	if diff < 0 {
		diff = -diff
	}
	return diff <= h.cfg.TimestampWindow
}

func (h *webhookHandlers) logAudit(r *http.Request, action string, actor string, resource string) {
	if h.cfg.Audit == nil {
		return
	}
	h.cfg.Audit.Log(r.Context(), AuditEvent{
		Action:    action,
		Actor:     actor,
		Resource:  resource,
		IP:        middleware.GetClientIP(r.Context()),
		Path:      r.URL.Path,
		RequestID: middleware.GetReqID(r.Context()),
		Timestamp: h.now().UTC(),
	})
}

func verifyWebhookHMAC(secrets []string, ts string, nonce string, body []byte, provided string) bool {
	if len(secrets) == 0 || !strings.HasPrefix(provided, "sha256=") {
		return false
	}
	providedBytes := []byte(strings.ToLower(strings.TrimSpace(provided)))
	for _, secret := range secrets {
		if secret == "" {
			continue
		}
		expected := []byte(SignWebhookPayload(secret, ts, nonce, body))
		if hmac.Equal(expected, providedBytes) {
			return true
		}
	}
	return false
}

func verifyRunStatusHMAC(secrets []string, runID string, ts string, provided string) bool {
	if len(secrets) == 0 || !strings.HasPrefix(provided, "sha256=") {
		return false
	}
	providedBytes := []byte(strings.ToLower(strings.TrimSpace(provided)))
	for _, secret := range secrets {
		if secret == "" {
			continue
		}
		expected := []byte(SignRunStatusRequest(secret, runID, ts))
		if hmac.Equal(expected, providedBytes) {
			return true
		}
	}
	return false
}

func isAllowedReleaseOfficer(email string, allowlist []string) bool {
	target := strings.ToLower(strings.TrimSpace(email))
	if target == "" {
		return false
	}
	for _, allowed := range allowlist {
		if strings.ToLower(strings.TrimSpace(allowed)) == target {
			return true
		}
	}
	return false
}

type internalHandlers struct {
	cfg InternalConfig
	now func() time.Time
}

func newInternalHandlers(cfg InternalConfig, now func() time.Time) *internalHandlers {
	if now == nil {
		now = time.Now
	}
	return &internalHandlers{cfg: cfg, now: now}
}

func (h *internalHandlers) internalTokens() []string {
	if h.cfg.InternalTokenProvider != nil {
		return h.cfg.InternalTokenProvider()
	}
	return h.cfg.InternalTokens
}

func (h *internalHandlers) cronSecrets() []string {
	if h.cfg.CronSecretProvider != nil {
		return h.cfg.CronSecretProvider()
	}
	return h.cfg.CronSecrets
}

func (h *internalHandlers) requireBearer(tokensFn func() []string, scope string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			reqID := middleware.GetReqID(r.Context())
			authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
			const prefix = "Bearer "
			if !strings.HasPrefix(authHeader, prefix) {
				h.logAuthFailed(r, scope)
				WriteProblemJSON(w, r, http.StatusUnauthorized, "UNAUTHORIZED", "Autentikasi Bearer token diperlukan.", reqID)
				return
			}

			provided := strings.TrimSpace(strings.TrimPrefix(authHeader, prefix))
			if provided == "" || !constantTimeTokenMatch(provided, tokensFn()) {
				h.logAuthFailed(r, scope)
				WriteProblemJSON(w, r, http.StatusUnauthorized, "UNAUTHORIZED", "Token autentikasi tidak valid.", reqID)
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func (h *internalHandlers) handleRollbackDataset(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetReqID(r.Context())
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))

	r.Body = http.MaxBytesReader(w, r.Body, DefaultWebhookMaxBodyBytes)
	var req RollbackRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		WriteProblemJSON(w, r, http.StatusBadRequest, "INVALID_PAYLOAD", "Payload rollback tidak valid.", reqID)
		return
	}

	req.Reason = strings.TrimSpace(req.Reason)
	req.TargetVersionID = strings.TrimSpace(req.TargetVersionID)
	req.Actor = strings.TrimSpace(req.Actor)
	if req.Actor == "" {
		req.Actor = "internal-ops"
	}

	if req.Reason == "" {
		WriteProblemJSON(w, r, http.StatusBadRequest, "REASON_REQUIRED", "Field reason wajib diisi untuk mencatat audit rollback.", reqID)
		return
	}

	if h.cfg.Rollback == nil {
		WriteProblemJSON(w, r, http.StatusServiceUnavailable, "ROLLBACK_UNAVAILABLE", "Layanan rollback belum terkonfigurasi.", reqID)
		return
	}

	result, err := h.cfg.Rollback.RollbackDataset(r.Context(), slug, req)
	if err != nil {
		WriteProblemJSON(w, r, http.StatusUnprocessableEntity, "ROLLBACK_FAILED", "Gagal memproses rollback dataset.", reqID)
		return
	}

	if h.cfg.Audit != nil {
		h.cfg.Audit.Log(r.Context(), AuditEvent{
			Action:    "dataset.rollback",
			Actor:     req.Actor,
			Resource:  slug,
			Reason:    req.Reason,
			IP:        middleware.GetClientIP(r.Context()),
			Path:      r.URL.Path,
			RequestID: reqID,
			Timestamp: h.now().UTC(),
		})
	}

	w.Header().Set("Cache-Control", "no-store")
	WriteJSON(w, http.StatusOK, result)
}

func (h *internalHandlers) handleCronSync(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetReqID(r.Context())

	var req CronSyncRequest
	if r.Body != nil {
		r.Body = http.MaxBytesReader(w, r.Body, DefaultWebhookMaxBodyBytes)
		_ = json.NewDecoder(r.Body).Decode(&req)
	}

	if h.cfg.Cron == nil {
		WriteProblemJSON(w, r, http.StatusServiceUnavailable, "CRON_UNAVAILABLE", "Layanan cron sync belum terkonfigurasi.", reqID)
		return
	}

	runID, err := h.cfg.Cron.TriggerScheduledSync(r.Context(), req)
	if err != nil {
		WriteProblemJSON(w, r, http.StatusInternalServerError, "CRON_SYNC_FAILED", "Gagal memicu cron sinkronisasi.", reqID)
		return
	}

	if h.cfg.Audit != nil {
		h.cfg.Audit.Log(r.Context(), AuditEvent{
			Action:    "cron.sync_triggered",
			Actor:     "github-actions-cron",
			Resource:  req.SourceKey,
			IP:        middleware.GetClientIP(r.Context()),
			Path:      r.URL.Path,
			RequestID: reqID,
			Timestamp: h.now().UTC(),
		})
	}

	w.Header().Set("Cache-Control", "no-store")
	WriteJSON(w, http.StatusAccepted, map[string]any{
		"sync_run_id": runID,
		"status":      "QUEUED",
	})
}

func (h *internalHandlers) logAuthFailed(r *http.Request, scope string) {
	if h.cfg.Audit == nil {
		return
	}
	h.cfg.Audit.Log(r.Context(), AuditEvent{
		Action:    "security.auth_failed",
		Actor:     "anonymous",
		Resource:  scope,
		IP:        middleware.GetClientIP(r.Context()),
		Path:      r.URL.Path,
		RequestID: middleware.GetReqID(r.Context()),
		Timestamp: h.now().UTC(),
	})
}

func constantTimeTokenMatch(provided string, allowed []string) bool {
	matched := false
	providedBytes := []byte(provided)
	for _, candidate := range allowed {
		if candidate == "" {
			continue
		}
		if subtle.ConstantTimeCompare(providedBytes, []byte(candidate)) == 1 {
			matched = true
		}
	}
	return matched
}
