package sync_test

import (
	"context"
	"errors"
	"strings"
	"testing"

	"nerasync-dashboard/services/api/internal/domain"
	syncpkg "nerasync-dashboard/services/api/internal/sync"
)

type alwaysFailRevalidator struct {
	calls int
}

func (r *alwaysFailRevalidator) Revalidate(context.Context, []string) error {
	r.calls++
	return errors.New("edge revalidate timeout")
}

func TestChaosScenarios3And4(t *testing.T) {
	t.Parallel()

	// Chaos Scenario 3: /api/revalidate gagal 3x -> DB tetap commit SUCCESS, alert Telegram terkirim
	t.Run("Chaos-3: revalidate 3x failure keeps DB commit intact and alerts Telegram", func(t *testing.T) {
		t.Parallel()

		wb, err := syncpkg.ExtractXLSXFile(context.Background(), fixturePath(t, "FIX-01-CLEAN.xlsx"))
		if err != nil {
			t.Fatalf("extract FIX-01: %v", err)
		}

		pub := newMemoryPublisher()
		reval := &alwaysFailRevalidator{}
		notif := &stubNotifier{}
		coord := &syncpkg.Coordinator{
			Locker:      syncpkg.NewMemorySourceLocker(nil),
			Publisher:   pub,
			Revalidator: reval,
			Notifier:    notif,
		}

		res, err := coord.Execute(context.Background(), syncpkg.SyncRequest{
			RunID:     "run-chaos-3",
			SourceKey: "src_synthetic_clean",
			Trigger:   "webhook",
			Workbook:  wb,
			SheetBlocks: map[string][]syncpkg.SheetBlockConfig{
				"LU_ADHB": {{
					HeaderRow: 2, DataStartRow: 3, DataEndRow: 20,
					CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
					Scheme: domain.SchemePDRBLU, PriceBasis: domain.PriceBasisADHB, DefaultMeasure: "nilai",
				}},
			},
			ValidationOptions: syncpkg.ValidationOptions{Classifications: standardClassifications()},
			RevalidateTags:    []string{"home", "dataset:pdrb-lu"},
		})
		if err != nil {
			t.Fatalf("Execute chaos-3 err: %v", err)
		}
		if res.Status != syncpkg.SyncStatusSuccess {
			t.Fatalf("status = %s, want SUCCESS (DB commit must not roll back)", res.Status)
		}
		if len(pub.published) != 1 {
			t.Fatalf("published = %d, want 1", len(pub.published))
		}
		if reval.calls != 3 {
			t.Fatalf("revalidate attempts = %d, want 3", reval.calls)
		}
		if len(notif.events) == 0 || !strings.Contains(notif.events[0].Summary, "revalidate") {
			t.Fatalf("expected Telegram alert for revalidate failure, got %+v", notif.events)
		}
	})

	// Chaos Scenario 4: Schema Drift & #REF! saat Published -> versi publik aktif lama tetap utuh 100%
	t.Run("Chaos-4: schema drift and #REF! errors preserve previous published version 100% intact", func(t *testing.T) {
		t.Parallel()

		pub := newMemoryPublisher()
		// Seed versi publik aktif yang sudah valid sebelumnya
		_, err := pub.PublishVersion(context.Background(), syncpkg.PublishRequest{
			SourceKey: "src_synthetic_errors",
			SyncRunID: "run-good-prev",
			Status:    syncpkg.VersionStatusPublished,
			Checksum:  "good-active-checksum",
		})
		if err != nil {
			t.Fatalf("seed previous active version: %v", err)
		}

		wbBad, err := syncpkg.ExtractXLSXFile(context.Background(), fixturePath(t, "FIX-03-CELL-ERRORS.xlsx"))
		if err != nil {
			t.Fatalf("extract FIX-03: %v", err)
		}

		notif := &stubNotifier{}
		coord := &syncpkg.Coordinator{
			Locker:    syncpkg.NewMemorySourceLocker(nil),
			Publisher: pub,
			Notifier:  notif,
		}

		res, err := coord.Execute(context.Background(), syncpkg.SyncRequest{
			RunID:     "run-chaos-4",
			SourceKey: "src_synthetic_errors",
			Trigger:   "webhook",
			Workbook:  wbBad,
			SheetBlocks: map[string][]syncpkg.SheetBlockConfig{
				"LU_ADHK": {{
					HeaderRow: 2, DataStartRow: 3, DataEndRow: 8,
					CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
					Scheme: domain.SchemePDRBLU, PriceBasis: domain.PriceBasisADHK, DefaultMeasure: "nilai",
				}},
			},
			ValidationOptions: syncpkg.ValidationOptions{Classifications: standardClassifications()},
		})
		if err != nil {
			t.Fatalf("Execute chaos-4 err: %v", err)
		}
		if res.Status != syncpkg.SyncStatusFailedValidation {
			t.Fatalf("status = %s, want FAILED_VALIDATION", res.Status)
		}
		// Versi publik lama wajib tetap 1 (tidak tertimpa) dan checksum tidak berubah!
		if len(pub.published) != 1 {
			t.Fatalf("bad sync must NOT publish new version; published=%d", len(pub.published))
		}
		activeSum, _ := pub.ActiveChecksum(context.Background(), "src_synthetic_errors")
		if activeSum != "good-active-checksum" {
			t.Fatalf("active checksum altered: got %q, want good-active-checksum", activeSum)
		}
		if len(notif.events) == 0 {
			t.Fatal("expected Telegram alert with exact cell refs")
		}
	})
}
