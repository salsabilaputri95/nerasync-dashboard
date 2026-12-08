package http

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

const maxConfigSyncBodyBytes int64 = 256 * 1024 // 256 KB untuk payload Config-as-Code YAML/JSON

// ConfigSyncRequest membawa ringkasan konfigurasi sources/datasets untuk disinkronkan ke DB.
type ConfigSyncRequest struct {
	Sources  []map[string]any `json:"sources"`
	Datasets []map[string]any `json:"datasets"`
	Reason   string           `json:"reason,omitempty"`
	Actor    string           `json:"actor,omitempty"`
}

// ConfigSyncResult merangkum hasil sinkronisasi Config-as-Code.
type ConfigSyncResult struct {
	SourcesUpserted  int       `json:"sources_upserted"`
	DatasetsUpserted int       `json:"datasets_upserted"`
	SyncedAt         time.Time `json:"synced_at"`
}

// MappingDryRunRequest menguji mapping sumber sebelum publikasi.
type MappingDryRunRequest struct {
	SourceKey string `json:"source_key"`
	Actor     string `json:"actor,omitempty"`
}

// MappingDryRunResult mengembalikan hasil uji mapping dry-run.
type MappingDryRunResult struct {
	SourceKey  string            `json:"source_key"`
	Status     string            `json:"status"`
	RowsMapped int               `json:"rows_mapped"`
	Issues     []WebhookRunIssue `json:"issues"`
}

// VersionDiffResult membandingkan versi kandidat terhadap versi aktif saat ini.
type VersionDiffResult struct {
	VersionID       string    `json:"version_id"`
	ActiveVersionID string    `json:"active_version_id,omitempty"`
	AddedRows       int       `json:"added_rows"`
	ModifiedRows    int       `json:"modified_rows"`
	RemovedRows     int       `json:"removed_rows"`
	GeneratedAt     time.Time `json:"generated_at"`
}

// VersionActionRequest dipakai untuk approve, reject, dan restore-archive versi dataset.
type VersionActionRequest struct {
	Reason string `json:"reason"`
	Actor  string `json:"actor,omitempty"`
}

// VersionActionResult mengembalikan status terbaru versi setelah aksi operasional.
type VersionActionResult struct {
	VersionID string    `json:"version_id"`
	Status    string    `json:"status"`
	Reason    string    `json:"reason"`
	UpdatedAt time.Time `json:"updated_at"`
}

// RetentionResult merangkum hasil pemeliharaan retensi harian (arsip & pembersihan nonce).
type RetentionResult struct {
	ArchivedVersions int       `json:"archived_versions"`
	PrunedNonces     int       `json:"pruned_nonces"`
	ExecutedAt       time.Time `json:"executed_at"`
}

// InternalOpsService menyediakan operasi manajemen Config-as-Code & siklus hidup versi (PEP-3).
type InternalOpsService interface {
	SyncConfig(ctx context.Context, req ConfigSyncRequest) (*ConfigSyncResult, error)
	DryRunMapping(ctx context.Context, req MappingDryRunRequest) (*MappingDryRunResult, error)
	GetVersionDiff(ctx context.Context, versionID string) (*VersionDiffResult, bool, error)
	ApproveVersion(ctx context.Context, versionID string, req VersionActionRequest) (*VersionActionResult, error)
	RejectVersion(ctx context.Context, versionID string, req VersionActionRequest) (*VersionActionResult, error)
	RestoreArchive(ctx context.Context, versionID string, req VersionActionRequest) (*VersionActionResult, error)
}

// MaintenanceService mengeksekusi tugas pemeliharaan terjadwal (CRON_SECRET).
type MaintenanceService interface {
	RunRetention(ctx context.Context) (*RetentionResult, error)
}

func (h *internalHandlers) handleConfigSync(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetReqID(r.Context())
	r.Body = http.MaxBytesReader(w, r.Body, maxConfigSyncBodyBytes)

	var req ConfigSyncRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		WriteProblemJSON(w, r, http.StatusBadRequest, "INVALID_PAYLOAD", "Payload config/sync tidak valid.", reqID)
		return
	}
	if len(req.Sources) == 0 && len(req.Datasets) == 0 {
		WriteProblemJSON(w, r, http.StatusBadRequest, "EMPTY_CONFIG_BUNDLE", "Minimal satu source atau dataset wajib disertakan.", reqID)
		return
	}
	if h.cfg.Ops == nil {
		WriteProblemJSON(w, r, http.StatusServiceUnavailable, "OPS_UNAVAILABLE", "Layanan internal ops belum terkonfigurasi.", reqID)
		return
	}

	actor := strings.TrimSpace(req.Actor)
	if actor == "" {
		actor = "internal-ops"
	}

	res, err := h.cfg.Ops.SyncConfig(r.Context(), req)
	if err != nil {
		WriteProblemJSON(w, r, http.StatusUnprocessableEntity, "CONFIG_SYNC_FAILED", "Gagal menyinkronkan konfigurasi.", reqID)
		return
	}

	h.recordInternalAudit(r, "config.sync", actor, "config", strings.TrimSpace(req.Reason), reqID)
	w.Header().Set("Cache-Control", "no-store")
	WriteJSON(w, http.StatusOK, res)
}

func (h *internalHandlers) handleMappingDryRun(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetReqID(r.Context())
	r.Body = http.MaxBytesReader(w, r.Body, DefaultWebhookMaxBodyBytes)

	var req MappingDryRunRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		WriteProblemJSON(w, r, http.StatusBadRequest, "INVALID_PAYLOAD", "Payload mappings/dry-run tidak valid.", reqID)
		return
	}
	req.SourceKey = strings.TrimSpace(req.SourceKey)
	if req.SourceKey == "" {
		WriteProblemJSON(w, r, http.StatusBadRequest, "SOURCE_KEY_REQUIRED", "Field source_key wajib diisi.", reqID)
		return
	}
	if h.cfg.Ops == nil {
		WriteProblemJSON(w, r, http.StatusServiceUnavailable, "OPS_UNAVAILABLE", "Layanan internal ops belum terkonfigurasi.", reqID)
		return
	}

	actor := strings.TrimSpace(req.Actor)
	if actor == "" {
		actor = "internal-ops"
	}

	res, err := h.cfg.Ops.DryRunMapping(r.Context(), req)
	if err != nil {
		WriteProblemJSON(w, r, http.StatusUnprocessableEntity, "DRY_RUN_FAILED", "Gagal menjalankan dry-run mapping.", reqID)
		return
	}

	h.recordInternalAudit(r, "mapping.dry_run", actor, req.SourceKey, "", reqID)
	w.Header().Set("Cache-Control", "no-store")
	WriteJSON(w, http.StatusOK, res)
}

func (h *internalHandlers) handleVersionDiff(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetReqID(r.Context())
	versionID := strings.TrimSpace(chi.URLParam(r, "id"))
	if h.cfg.Ops == nil {
		WriteProblemJSON(w, r, http.StatusServiceUnavailable, "OPS_UNAVAILABLE", "Layanan internal ops belum terkonfigurasi.", reqID)
		return
	}

	diff, found, err := h.cfg.Ops.GetVersionDiff(r.Context(), versionID)
	if err != nil {
		WriteProblemJSON(w, r, http.StatusInternalServerError, "DIFF_FAILED", "Gagal menghitung diff versi.", reqID)
		return
	}
	if !found || diff == nil {
		writeUniformNotFound(w, r)
		return
	}

	w.Header().Set("Cache-Control", "no-store")
	WriteJSON(w, http.StatusOK, diff)
}

func (h *internalHandlers) handleVersionMutation(
	w http.ResponseWriter,
	r *http.Request,
	auditAction string,
	execFn func(ctx context.Context, versionID string, req VersionActionRequest) (*VersionActionResult, error),
) {
	reqID := middleware.GetReqID(r.Context())
	versionID := strings.TrimSpace(chi.URLParam(r, "id"))
	r.Body = http.MaxBytesReader(w, r.Body, DefaultWebhookMaxBodyBytes)

	var req VersionActionRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		WriteProblemJSON(w, r, http.StatusBadRequest, "INVALID_PAYLOAD", "Payload aksi versi tidak valid.", reqID)
		return
	}
	req.Reason = strings.TrimSpace(req.Reason)
	req.Actor = strings.TrimSpace(req.Actor)
	if req.Actor == "" {
		req.Actor = "internal-ops"
	}
	if req.Reason == "" {
		WriteProblemJSON(w, r, http.StatusBadRequest, "REASON_REQUIRED", "Field reason wajib diisi untuk mencatat audit.", reqID)
		return
	}
	if h.cfg.Ops == nil {
		WriteProblemJSON(w, r, http.StatusServiceUnavailable, "OPS_UNAVAILABLE", "Layanan internal ops belum terkonfigurasi.", reqID)
		return
	}

	res, err := execFn(r.Context(), versionID, req)
	if err != nil {
		WriteProblemJSON(w, r, http.StatusUnprocessableEntity, "VERSION_ACTION_FAILED", "Gagal memperbarui status versi.", reqID)
		return
	}

	h.recordInternalAudit(r, auditAction, req.Actor, versionID, req.Reason, reqID)
	w.Header().Set("Cache-Control", "no-store")
	WriteJSON(w, http.StatusOK, res)
}

func (h *internalHandlers) handleApproveVersion(w http.ResponseWriter, r *http.Request) {
	h.handleVersionMutation(w, r, "version.approve", func(ctx context.Context, id string, req VersionActionRequest) (*VersionActionResult, error) {
		return h.cfg.Ops.ApproveVersion(ctx, id, req)
	})
}

func (h *internalHandlers) handleRejectVersion(w http.ResponseWriter, r *http.Request) {
	h.handleVersionMutation(w, r, "version.reject", func(ctx context.Context, id string, req VersionActionRequest) (*VersionActionResult, error) {
		return h.cfg.Ops.RejectVersion(ctx, id, req)
	})
}

func (h *internalHandlers) handleRestoreArchive(w http.ResponseWriter, r *http.Request) {
	h.handleVersionMutation(w, r, "version.restore_archive", func(ctx context.Context, id string, req VersionActionRequest) (*VersionActionResult, error) {
		return h.cfg.Ops.RestoreArchive(ctx, id, req)
	})
}

func (h *internalHandlers) handleMaintenanceRetention(w http.ResponseWriter, r *http.Request) {
	reqID := middleware.GetReqID(r.Context())
	if h.cfg.Maintenance == nil {
		WriteProblemJSON(w, r, http.StatusServiceUnavailable, "MAINTENANCE_UNAVAILABLE", "Layanan retensi belum terkonfigurasi.", reqID)
		return
	}

	res, err := h.cfg.Maintenance.RunRetention(r.Context())
	if err != nil {
		WriteProblemJSON(w, r, http.StatusInternalServerError, "RETENTION_FAILED", "Gagal menjalankan tugas retensi.", reqID)
		return
	}

	h.recordInternalAudit(r, "maintenance.retention", "github-actions-cron", "retention", "", reqID)
	w.Header().Set("Cache-Control", "no-store")
	WriteJSON(w, http.StatusOK, res)
}

func (h *internalHandlers) recordInternalAudit(r *http.Request, action string, actor string, resource string, reason string, reqID string) {
	if h.cfg.Audit == nil {
		return
	}
	h.cfg.Audit.Log(r.Context(), AuditEvent{
		Action:    action,
		Actor:     actor,
		Resource:  resource,
		Reason:    reason,
		IP:        middleware.GetClientIP(r.Context()),
		Path:      r.URL.Path,
		RequestID: reqID,
		Timestamp: h.now().UTC(),
	})
}
