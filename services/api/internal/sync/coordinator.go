package sync

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sync"
	"time"

	"nerasync-dashboard/services/api/internal/domain"
)

// SyncStatus mencerminkan enum sync_status pada PostgreSQL.
type SyncStatus string

const (
	SyncStatusQueued            SyncStatus = "QUEUED"
	SyncStatusRunning           SyncStatus = "RUNNING"
	SyncStatusSuccess           SyncStatus = "SUCCESS"
	SyncStatusSkippedNoChange   SyncStatus = "SKIPPED_NO_CHANGE"
	SyncStatusFailedValidation  SyncStatus = "FAILED_VALIDATION"
	SyncStatusFailedSchemaDrift SyncStatus = "FAILED_SCHEMA_DRIFT"
	SyncStatusFailedSource      SyncStatus = "FAILED_SOURCE"
	SyncStatusFailedInternal    SyncStatus = "FAILED_INTERNAL"
	SyncStatusInterrupted       SyncStatus = "INTERRUPTED"
	SyncStatusBlockedDraft      SyncStatus = "BLOCKED_DRAFT"
)

// VersionStatus mencerminkan enum version_status pada PostgreSQL.
type VersionStatus string

const (
	VersionStatusStaged      VersionStatus = "STAGED"
	VersionStatusNeedsReview VersionStatus = "NEEDS_REVIEW"
	VersionStatusScheduled   VersionStatus = "SCHEDULED"
	VersionStatusPublished   VersionStatus = "PUBLISHED"
	VersionStatusRejected    VersionStatus = "REJECTED"
	VersionStatusRolledBack  VersionStatus = "ROLLED_BACK"
)

// SourceLocker menegakkan penguncian per sumber (sync_lock_until) dan request coalescing.
type SourceLocker interface {
	Acquire(sourceKey, runID string, ttl time.Duration) (acquired bool, activeRunID string)
	Release(sourceKey, runID string)
}

type lockEntry struct {
	runID     string
	expiresAt time.Time
}

// MemorySourceLocker adalah implementasi thread-safe untuk pengujian & proses tunggal.
type MemorySourceLocker struct {
	mu    sync.Mutex
	locks map[string]lockEntry
	nowFn func() time.Time
}

// NewMemorySourceLocker membangun locker in-memory dengan sumber jam opsional.
func NewMemorySourceLocker(nowFn func() time.Time) *MemorySourceLocker {
	if nowFn == nil {
		nowFn = time.Now
	}
	return &MemorySourceLocker{
		locks: make(map[string]lockEntry),
		nowFn: nowFn,
	}
}

// Acquire mengunci sourceKey bila belum terkunci atau sudah kedaluwarsa;
// jika sedang aktif, mengembalikan (false, activeRunID) untuk coalescing.
func (l *MemorySourceLocker) Acquire(sourceKey, runID string, ttl time.Duration) (bool, string) {
	l.mu.Lock()
	defer l.mu.Unlock()

	now := l.nowFn()
	if cur, ok := l.locks[sourceKey]; ok && now.Before(cur.expiresAt) {
		return false, cur.runID
	}
	l.locks[sourceKey] = lockEntry{
		runID:     runID,
		expiresAt: now.Add(ttl),
	}
	return true, runID
}

// Release melepas kunci hanya jika dimiliki oleh runID yang bersangkutan.
func (l *MemorySourceLocker) Release(sourceKey, runID string) {
	l.mu.Lock()
	defer l.mu.Unlock()

	if cur, ok := l.locks[sourceKey]; ok && cur.runID == runID {
		delete(l.locks, sourceKey)
	}
}

// PublishRequest berisi paket atomik versi baru yang siap disimpan ke PostgreSQL.
type PublishRequest struct {
	SourceKey     string
	SyncRunID     string
	Status        VersionStatus
	ReleasePeriod string
	ReleaseNote   string
	PublishAtUTC  time.Time
	Checksum      string
	Observations  []domain.Observation
}

// VersionPublisher menangani pembacaan checksum aktif dan penulisan transaksi atomik versi baru.
type VersionPublisher interface {
	ActiveChecksum(ctx context.Context, sourceKey string) (string, error)
	PublishVersion(ctx context.Context, req PublishRequest) (versionID string, err error)
}

// Revalidator memicu pembaruan cache Edge di Cloudflare Workers (/api/revalidate).
type Revalidator interface {
	Revalidate(ctx context.Context, tags []string) error
}

// AlertEvent merangkum notifikasi kegagalan atau anomali untuk Telegram Tim IT.
type AlertEvent struct {
	SourceKey string
	Trigger   string
	SyncRunID string
	Status    SyncStatus
	Summary   string
	Issues    []ValidationIssue
}

// AlertNotifier mengirim notifikasi operasional real-time.
type AlertNotifier interface {
	SendAlert(ctx context.Context, event AlertEvent) error
}

// SyncRequest membawa seluruh masukan untuk satu siklus sinkronisasi sumber.
type SyncRequest struct {
	RunID             string
	SourceKey         string
	Trigger           string
	IsDryRun          bool
	Workbook          *RawWorkbook
	LoadWorkbookFn    func(ctx context.Context) (*RawWorkbook, error)
	SheetBlocks       map[string][]SheetBlockConfig
	ValidationOptions ValidationOptions
	RevalidateTags    []string
}

// SyncResult berisi status akhir, daftar isu, dan metadata hasil run.
type SyncResult struct {
	RunID         string
	CoalescedWith string
	Status        SyncStatus
	VersionStatus VersionStatus
	VersionID     string
	Checksum      string
	RowsMapped    int
	Issues        []ValidationIssue
}

// Coordinator mengorkestrasi kunci sumber, ekstraksi, mapping, validasi,
// publikasi atomik, revalidasi cache, dan alert Telegram.
type Coordinator struct {
	Locker      SourceLocker
	Publisher   VersionPublisher
	Revalidator Revalidator
	Notifier    AlertNotifier
	LockTTL     time.Duration
	NowFn       func() time.Time
}

// Execute menjalankan satu siklus sinkronisasi penuh dengan prinsip fail-closed
// serta penanganan SIGTERM / pembatalan context (INTERRUPTED).
func (c *Coordinator) Execute(ctx context.Context, req SyncRequest) (SyncResult, error) {
	nowFn := c.NowFn
	if nowFn == nil {
		nowFn = time.Now
	}
	lockTTL := c.LockTTL
	if lockTTL <= 0 {
		lockTTL = 5 * time.Minute
	}

	res := SyncResult{RunID: req.RunID}

	if c.Locker != nil {
		acquired, activeID := c.Locker.Acquire(req.SourceKey, req.RunID, lockTTL)
		if !acquired {
			res.Status = SyncStatusRunning
			res.CoalescedWith = activeID
			return res, nil
		}
		defer c.Locker.Release(req.SourceKey, req.RunID)
	}

	if err := ctx.Err(); err != nil {
		res.Status = SyncStatusInterrupted
		return res, err
	}

	wb := req.Workbook
	if wb == nil && req.LoadWorkbookFn != nil {
		loaded, err := req.LoadWorkbookFn(ctx)
		if err != nil {
			if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
				res.Status = SyncStatusInterrupted
				return res, err
			}
			res.Status = SyncStatusFailedSource
			c.dispatchAlert(ctx, req, res.Status, fmt.Sprintf("Gagal menarik sumber: %v", err), nil)
			return res, err
		}
		wb = loaded
	}
	if wb == nil {
		res.Status = SyncStatusFailedSource
		return res, errors.New("workbook is nil")
	}

	// 1. Gatekeeper _SINERGI (fail-closed)
	meta, hasSinergi := ParseSinergiSheet(wb)
	if !hasSinergi {
		res.Status = SyncStatusFailedSource
		res.Issues = []ValidationIssue{{
			Severity:  SeverityError,
			RuleCode:  domain.RuleSheetMissing,
			SheetName: "_SINERGI",
			CellRef:   "'_SINERGI'!A1",
			Message:   "Tab kontrol wajib _SINERGI tidak ditemukan.",
		}}
		c.dispatchAlert(ctx, req, res.Status, "Sheet _SINERGI hilang.", res.Issues)
		return res, nil
	}

	gateIssues := ValidateGatekeeper(wb, meta, req.SourceKey, req.IsDryRun)
	res.Issues = append(res.Issues, gateIssues...)
	for _, iss := range gateIssues {
		if iss.RuleCode == domain.RuleStatusNotPublished {
			res.Status = SyncStatusBlockedDraft
			return res, nil
		}
		if iss.RuleCode == domain.RuleSourceKeyMismatch || iss.RuleCode == domain.RuleSheetMissing {
			res.Status = SyncStatusFailedSource
			c.dispatchAlert(ctx, req, res.Status, iss.Message, res.Issues)
			return res, nil
		}
	}

	// 2. Dynamic Mapping setiap sheet & blok yang diaktifkan
	matcher := NewClassificationMatcher(req.ValidationOptions.Classifications)
	var allMapped []MappedObservation
	hasDrift := false

	for _, sheetName := range meta.PublishedSheets {
		if err := ctx.Err(); err != nil {
			res.Status = SyncStatusInterrupted
			return res, err
		}
		sh := wb.Sheets[sheetName]
		blocks := req.SheetBlocks[sheetName]
		for _, blk := range blocks {
			mapped, mapIssues := MapSheetBlock(sh, blk, matcher)
			allMapped = append(allMapped, mapped...)
			res.Issues = append(res.Issues, mapIssues...)
			for _, mi := range mapIssues {
				if mi.RuleCode == domain.RuleHeaderSignatureMismatch {
					hasDrift = true
				}
			}
		}
	}

	if hasDrift {
		res.Status = SyncStatusFailedSchemaDrift
		c.dispatchAlert(ctx, req, res.Status, "Schema drift terdeteksi pada header spreadsheet.", res.Issues)
		return res, nil
	}

	// 3. Validasi domain & cross-check
	valIssues := ValidateObservations(allMapped, req.ValidationOptions)
	res.Issues = append(res.Issues, valIssues...)

	hasError := false
	needsReview := false
	for _, iss := range res.Issues {
		if iss.Severity == SeverityError {
			hasError = true
		}
		if iss.RuleCode == domain.RuleRowCountDeltaAnomaly || iss.RuleCode == domain.RuleHistoricalOutlierSpike {
			needsReview = true
		}
	}

	if hasError {
		res.Status = SyncStatusFailedValidation
		c.dispatchAlert(ctx, req, res.Status, "Validasi gagal; data publik lama tetap utuh.", res.Issues)
		return res, nil
	}

	observations := make([]domain.Observation, 0, len(allMapped))
	for _, m := range allMapped {
		observations = append(observations, m.Observation)
	}
	res.RowsMapped = len(observations)
	res.Checksum = ComputeDatasetChecksum(observations)

	if req.IsDryRun {
		res.Status = SyncStatusSuccess
		return res, nil
	}

	if err := ctx.Err(); err != nil {
		res.Status = SyncStatusInterrupted
		return res, err
	}

	// 4. Cek idempotensi checksum (SKIPPED_NO_CHANGE)
	if c.Publisher != nil {
		activeSum, err := c.Publisher.ActiveChecksum(ctx, req.SourceKey)
		if err == nil && activeSum != "" && activeSum == res.Checksum {
			res.Status = SyncStatusSkippedNoChange
			return res, nil
		}
	}

	// 5. Tentukan status versi & waktu rilis (WIB -> UTC)
	nowUTC := nowFn().UTC()
	publishAt := nowUTC
	versionStatus := VersionStatusPublished

	if meta.JadwalRilis != "" {
		parsed, err := domain.ParseEmbargoWIB(meta.JadwalRilis)
		if err != nil {
			res.Status = SyncStatusFailedValidation
			res.Issues = append(res.Issues, ValidationIssue{
				Severity:  SeverityError,
				RuleCode:  domain.RuleNumericRequired,
				SheetName: "_SINERGI",
				CellRef:   "'_SINERGI'!B4",
				Message:   fmt.Sprintf("Format jadwal_rilis tidak valid: %q.", meta.JadwalRilis),
			})
			return res, nil
		}
		publishAt = parsed
		if publishAt.After(nowUTC) {
			versionStatus = VersionStatusScheduled
		}
	}
	if needsReview {
		versionStatus = VersionStatusNeedsReview
	}
	res.VersionStatus = versionStatus

	// 6. Publikasi atomik ke database
	if c.Publisher != nil {
		vid, err := c.Publisher.PublishVersion(ctx, PublishRequest{
			SourceKey:     req.SourceKey,
			SyncRunID:     req.RunID,
			Status:        versionStatus,
			ReleasePeriod: meta.PeriodeRilis,
			ReleaseNote:   meta.CatatanRilis,
			PublishAtUTC:  publishAt,
			Checksum:      res.Checksum,
			Observations:  observations,
		})
		if err != nil {
			if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
				res.Status = SyncStatusInterrupted
				return res, err
			}
			res.Status = SyncStatusFailedInternal
			c.dispatchAlert(ctx, req, res.Status, fmt.Sprintf("Gagal publish atomik: %v", err), res.Issues)
			return res, err
		}
		res.VersionID = vid
	}

	res.Status = SyncStatusSuccess

	if versionStatus == VersionStatusNeedsReview {
		c.dispatchAlert(ctx, req, res.Status, "Anomali terdeteksi; versi disimpan sebagai NEEDS_REVIEW.", res.Issues)
		return res, nil
	}

	// 7. On-demand revalidation Cloudflare Workers (3x retry; kegagalan tidak membatalkan transaksi DB)
	if versionStatus == VersionStatusPublished && c.Revalidator != nil && len(req.RevalidateTags) > 0 {
		revalErr := RetryWithBackoff(ctx, 3, 200*time.Millisecond, func(rctx context.Context) error {
			return c.Revalidator.Revalidate(rctx, req.RevalidateTags)
		})
		if revalErr != nil {
			c.dispatchAlert(ctx, req, res.Status, fmt.Sprintf("Versi berhasil publish, tetapi /api/revalidate gagal setelah 3x retry: %v", revalErr), nil)
		}
	}

	return res, nil
}

func (c *Coordinator) dispatchAlert(ctx context.Context, req SyncRequest, status SyncStatus, summary string, issues []ValidationIssue) {
	if c.Notifier == nil {
		return
	}
	_ = c.Notifier.SendAlert(ctx, AlertEvent{
		SourceKey: req.SourceKey,
		Trigger:   req.Trigger,
		SyncRunID: req.RunID,
		Status:    status,
		Summary:   summary,
		Issues:    issues,
	})
}

// HTTPRevalidator mengirim POST /api/revalidate ber-Bearer token ke Cloudflare Workers.
type HTTPRevalidator struct {
	Endpoint string
	Secret   string
	Client   *http.Client
}

// Revalidate memicu pembaruan cache tag pada Cloudflare Workers.
func (r *HTTPRevalidator) Revalidate(ctx context.Context, tags []string) error {
	if r.Endpoint == "" || r.Secret == "" {
		return errors.New("revalidator endpoint or secret is empty")
	}
	client := r.Client
	if client == nil {
		client = &http.Client{Timeout: 8 * time.Second}
	}

	body, err := json.Marshal(map[string]any{"tags": tags})
	if err != nil {
		return fmt.Errorf("marshal revalidate payload: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, r.Endpoint, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("build revalidate request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+r.Secret)

	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("send revalidate request: %w", err)
	}
	defer func() {
		_ = resp.Body.Close()
	}()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("revalidate returned HTTP %d", resp.StatusCode)
	}
	return nil
}
