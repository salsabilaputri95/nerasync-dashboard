package sync_test

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"runtime"
	gosync "sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/xuri/excelize/v2"

	"nerasync-dashboard/services/api/internal/domain"
	syncpkg "nerasync-dashboard/services/api/internal/sync"
)

func fixturePath(t *testing.T, filename string) string {
	t.Helper()
	return filepath.Join("..", "..", "..", "..", "fixtures", "spreadsheets", filename)
}

func standardClassifications() []syncpkg.ClassificationRef {
	return []syncpkg.ClassificationRef{
		// PDRB_LU (17 kategori + subkategori C + TOTAL)
		{Scheme: domain.SchemePDRBLU, Code: "A", Name: "Pertanian, Kehutanan, dan Perikanan", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "B", Name: "Pertambangan dan Penggalian", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "C", Name: "Industri Pengolahan", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "C.10", ParentCode: "C", Name: "Industri Makanan dan Minuman", Level: 2},
		{Scheme: domain.SchemePDRBLU, Code: "C.11", ParentCode: "C", Name: "Industri Pengolahan Tembakau", Level: 2},
		{Scheme: domain.SchemePDRBLU, Code: "D", Name: "Pengadaan Listrik dan Gas", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "E", Name: "Pengadaan Air, Pengelolaan Sampah, Limbah dan Daur Ulang", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "F", Name: "Konstruksi", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "G", Name: "Perdagangan Besar dan Eceran; Reparasi Mobil dan Sepeda Motor", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "H", Name: "Transportasi dan Pergudangan", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "I", Name: "Penyediaan Akomodasi dan Makan Minum", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "J", Name: "Informasi dan Komunikasi", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "K", Name: "Jasa Keuangan dan Asuransi", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "L", Name: "Real Estat", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "M,N", Name: "Jasa Perusahaan", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "O", Name: "Administrasi Pemerintahan, Pertahanan dan Jaminan Sosial Wajib", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "P", Name: "Jasa Pendidikan", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "Q", Name: "Jasa Kesehatan dan Kegiatan Sosial", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "R,S,T,U", Name: "Jasa Lainnya", Level: 1},
		{Scheme: domain.SchemePDRBLU, Code: "TOTAL", Name: "PRODUK DOMESTIK REGIONAL BRUTO", Level: 0},

		// PDRB_PENG (6 komponen + TOTAL; PI & NET_EX boleh negatif)
		{Scheme: domain.SchemePDRBPeng, Code: "PK_RT", Name: "Pengeluaran Konsumsi Rumah Tangga", Level: 1},
		{Scheme: domain.SchemePDRBPeng, Code: "PK_LNPRT", Name: "Pengeluaran Konsumsi LNPRT", Level: 1},
		{Scheme: domain.SchemePDRBPeng, Code: "PK_P", Name: "Pengeluaran Konsumsi Pemerintah", Level: 1},
		{Scheme: domain.SchemePDRBPeng, Code: "PMTB", Name: "Pembentukan Modal Tetap Bruto", Level: 1},
		{Scheme: domain.SchemePDRBPeng, Code: "PI", Name: "Perubahan Inventori", Level: 1, AllowNegative: true},
		{Scheme: domain.SchemePDRBPeng, Code: "NET_EX", Name: "Net Ekspor Barang dan Jasa", Level: 1, AllowNegative: true},
		{Scheme: domain.SchemePDRBPeng, Code: "TOTAL", Name: "PRODUK DOMESTIK REGIONAL BRUTO", Level: 0},

		// PDRB_KABKOTA (sampel SulSel + aliases)
		{Scheme: domain.SchemePDRBKabKota, Code: "7301", Name: "Kepulauan Selayar", Level: 1, Aliases: []string{"Kab. Kepulauan Selayar", "Kep. Selayar", "Selayar"}},
		{Scheme: domain.SchemePDRBKabKota, Code: "7302", Name: "Bulukumba", Level: 1, Aliases: []string{"Kab. Bulukumba"}},
		{Scheme: domain.SchemePDRBKabKota, Code: "7309", Name: "Pangkajene dan Kepulauan", Level: 1, Aliases: []string{"Pangkep", "Kab. Pangkep"}},
		{Scheme: domain.SchemePDRBKabKota, Code: "7314", Name: "Sidenreng Rappang", Level: 1, Aliases: []string{"Sidrap", "Kab. Sidrap"}},
		{Scheme: domain.SchemePDRBKabKota, Code: "7371", Name: "Kota Makassar", Level: 1, Aliases: []string{"Makassar", "Makasar"}},
		{Scheme: domain.SchemePDRBKabKota, Code: "7372", Name: "Kota Parepare", Level: 1, Aliases: []string{"Parepare", "Pare-Pare"}},
		{Scheme: domain.SchemePDRBKabKota, Code: "7300", Name: "Sulawesi Selatan", Level: 0, Aliases: []string{"Provinsi Sulawesi Selatan", "TOTAL"}},
	}
}

type memoryPublisher struct {
	mu         gosync.Mutex
	checksums  map[string]string
	published  []syncpkg.PublishRequest
	publishErr error
	versionSeq int
}

func newMemoryPublisher() *memoryPublisher {
	return &memoryPublisher{
		checksums: make(map[string]string),
	}
}

func (p *memoryPublisher) ActiveChecksum(_ context.Context, sourceKey string) (string, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.checksums[sourceKey], nil
}

func (p *memoryPublisher) PublishVersion(_ context.Context, req syncpkg.PublishRequest) (string, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.publishErr != nil {
		return "", p.publishErr
	}
	p.versionSeq++
	id := fmt.Sprintf("ver-%03d", p.versionSeq)
	p.published = append(p.published, req)
	if req.Status == syncpkg.VersionStatusPublished || req.Status == syncpkg.VersionStatusScheduled {
		p.checksums[req.SourceKey] = req.Checksum
	}
	return id, nil
}

type stubRevalidator struct {
	mu    gosync.Mutex
	calls [][]string
	err   error
}

func (r *stubRevalidator) Revalidate(_ context.Context, tags []string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.calls = append(r.calls, append([]string(nil), tags...))
	return r.err
}

type stubNotifier struct {
	mu     gosync.Mutex
	events []syncpkg.AlertEvent
}

func (n *stubNotifier) SendAlert(_ context.Context, event syncpkg.AlertEvent) error {
	n.mu.Lock()
	defer n.mu.Unlock()
	n.events = append(n.events, event)
	return nil
}

func collectRuleCodes(issues []syncpkg.ValidationIssue) map[domain.RuleCode]bool {
	got := make(map[domain.RuleCode]bool, len(issues))
	for _, iss := range issues {
		got[iss.RuleCode] = true
	}
	return got
}

func collectCellRefs(issues []syncpkg.ValidationIssue) map[string]bool {
	got := make(map[string]bool, len(issues))
	for _, iss := range issues {
		got[iss.CellRef] = true
	}
	return got
}

func TestGoldenFixturesAll20RuleCodes(t *testing.T) {
	t.Parallel()

	covered := make(map[domain.RuleCode]bool)
	recordCovered := func(issues []syncpkg.ValidationIssue) {
		for _, iss := range issues {
			covered[iss.RuleCode] = true
		}
	}

	// 1. FIX-01-CLEAN.xlsx -> SUCCESS, skip empty cells, repeat run -> SKIPPED_NO_CHANGE
	t.Run("FIX-01-CLEAN publishes cleanly and skips on identical checksum", func(t *testing.T) {
		wb, err := syncpkg.ExtractXLSXFile(context.Background(), fixturePath(t, "FIX-01-CLEAN.xlsx"))
		if err != nil {
			t.Fatalf("ExtractXLSXFile FIX-01: %v", err)
		}

		pub := newMemoryPublisher()
		reval := &stubRevalidator{}
		notif := &stubNotifier{}
		coord := &syncpkg.Coordinator{
			Locker:      syncpkg.NewMemorySourceLocker(nil),
			Publisher:   pub,
			Revalidator: reval,
			Notifier:    notif,
		}

		req := syncpkg.SyncRequest{
			RunID:     "run-fix01-1",
			SourceKey: "src_synthetic_clean",
			Trigger:   "webhook",
			Workbook:  wb,
			SheetBlocks: map[string][]syncpkg.SheetBlockConfig{
				"LU_ADHB": {{
					HeaderRow: 2, DataStartRow: 3, DataEndRow: 20,
					CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
					Scheme: domain.SchemePDRBLU, PriceBasis: domain.PriceBasisADHB, DefaultMeasure: "nilai",
				}},
				"LU_ADHK": {{
					HeaderRow: 2, DataStartRow: 3, DataEndRow: 20,
					CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
					Scheme: domain.SchemePDRBLU, PriceBasis: domain.PriceBasisADHK, DefaultMeasure: "nilai",
				}},
				"PENG_ADHB": {{
					HeaderRow: 2, DataStartRow: 3, DataEndRow: 9,
					CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
					Scheme: domain.SchemePDRBPeng, PriceBasis: domain.PriceBasisADHB, DefaultMeasure: "nilai",
				}},
				"PDRB_KABKOTA": {
					{
						HeaderRow: 2, DataStartRow: 3, DataEndRow: 7,
						CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
						Scheme: domain.SchemePDRBKabKota, PriceBasis: domain.PriceBasisADHB, DefaultMeasure: "nilai",
					},
					{
						HeaderRow: 10, DataStartRow: 11, DataEndRow: 15,
						CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
						Scheme: domain.SchemePDRBKabKota, PriceBasis: domain.PriceBasisADHK, DefaultMeasure: "nilai",
					},
				},
			},
			ValidationOptions: syncpkg.ValidationOptions{
				Classifications: standardClassifications(),
			},
			RevalidateTags: []string{"home", "dataset:pdrb-lu"},
		}

		res, err := coord.Execute(context.Background(), req)
		if err != nil {
			t.Fatalf("Execute FIX-01 err: %v", err)
		}
		if res.Status != syncpkg.SyncStatusSuccess {
			t.Fatalf("FIX-01 status = %s, want SUCCESS; issues=%+v", res.Status, res.Issues)
		}
		if res.VersionStatus != syncpkg.VersionStatusPublished {
			t.Fatalf("FIX-01 version status = %s, want PUBLISHED", res.VersionStatus)
		}
		if len(res.Issues) != 0 {
			t.Fatalf("FIX-01 unexpected issues: %+v", res.Issues)
		}
		if len(reval.calls) != 1 {
			t.Fatalf("expected 1 revalidate call, got %d", len(reval.calls))
		}
		if len(pub.published) != 1 {
			t.Fatalf("expected 1 published version, got %d", len(pub.published))
		}

		// Verifikasi rule Skip Empty Periods: nilai '-' / kosong tidak dimasukkan, hanya periode berisi data yang terpetakan.
		for _, o := range pub.published[0].Observations {
			if o.Value == nil {
				t.Fatalf("unexpected nil observation published: %+v", o)
			}
		}

		// Repeat run identik -> SKIPPED_NO_CHANGE tanpa publish ulang
		req.RunID = "run-fix01-2"
		res2, err := coord.Execute(context.Background(), req)
		if err != nil {
			t.Fatalf("repeat Execute FIX-01 err: %v", err)
		}
		if res2.Status != syncpkg.SyncStatusSkippedNoChange {
			t.Fatalf("repeat status = %s, want SKIPPED_NO_CHANGE", res2.Status)
		}
		if len(pub.published) != 1 {
			t.Fatalf("repeat run must not create duplicate version, got %d", len(pub.published))
		}
	})

	// 2. FIX-02-GATE-DRIFT.xlsx -> 5 rule_codes
	t.Run("FIX-02-GATE-DRIFT catches gatekeeper and schema drift rules", func(t *testing.T) {
		wb, err := syncpkg.ExtractXLSXFile(context.Background(), fixturePath(t, "FIX-02-GATE-DRIFT.xlsx"))
		if err != nil {
			t.Fatalf("ExtractXLSXFile FIX-02: %v", err)
		}

		coord := &syncpkg.Coordinator{
			Locker:    syncpkg.NewMemorySourceLocker(nil),
			Publisher: newMemoryPublisher(),
		}
		res, err := coord.Execute(context.Background(), syncpkg.SyncRequest{
			RunID:     "run-fix02-gate",
			SourceKey: "src_expected_key",
			Trigger:   "webhook",
			Workbook:  wb,
		})
		if err != nil {
			t.Fatalf("Execute FIX-02 err: %v", err)
		}
		if res.Status != syncpkg.SyncStatusBlockedDraft {
			t.Fatalf("FIX-02 status = %s, want BLOCKED_DRAFT", res.Status)
		}
		recordCovered(res.Issues)

		// Periksa schema drift pada tab LU_ADHB terhadap signature ekspektasi
		expectedHeaders := []string{"Kode", "Lapangan Usaha", "2025-TW1", "2025-TW2"}
		expectedSig := syncpkg.ComputeHeaderSignature(expectedHeaders)
		matcher := syncpkg.NewClassificationMatcher(standardClassifications())
		_, driftIssues := syncpkg.MapSheetBlock(wb.Sheets["LU_ADHB"], syncpkg.SheetBlockConfig{
			HeaderRow:         2,
			DataStartRow:      3,
			CodeCol:           "A",
			LabelCol:          "B",
			DefaultRegionCode: "7300",
			Scheme:            domain.SchemePDRBLU,
			PriceBasis:        domain.PriceBasisADHB,
			DefaultMeasure:    "nilai",
			ExpectedHeaderSig: expectedSig,
			ExpectedHeaders:   expectedHeaders,
		}, matcher)
		recordCovered(driftIssues)

		allIssues := append(res.Issues, driftIssues...)
		got := collectRuleCodes(allIssues)
		want := []domain.RuleCode{
			domain.RuleStatusNotPublished,
			domain.RuleSourceKeyMismatch,
			domain.RuleSheetMissing,
			domain.RuleHeaderSignatureMismatch,
			domain.RuleExtraUnmappedColumn,
		}
		for _, code := range want {
			if !got[code] {
				t.Errorf("FIX-02 missing expected rule_code %s; got=%+v", code, allIssues)
			}
		}
	})

	// 3. FIX-03-CELL-ERRORS.xlsx -> 6 rule_codes + exact 8 cell coordinates
	t.Run("FIX-03-CELL-ERRORS catches all 6 cell error rules with exact coordinates", func(t *testing.T) {
		wb, err := syncpkg.ExtractXLSXFile(context.Background(), fixturePath(t, "FIX-03-CELL-ERRORS.xlsx"))
		if err != nil {
			t.Fatalf("ExtractXLSXFile FIX-03: %v", err)
		}

		notif := &stubNotifier{}
		coord := &syncpkg.Coordinator{
			Locker:    syncpkg.NewMemorySourceLocker(nil),
			Publisher: newMemoryPublisher(),
			Notifier:  notif,
		}
		res, err := coord.Execute(context.Background(), syncpkg.SyncRequest{
			RunID:     "run-fix03",
			SourceKey: "src_synthetic_errors",
			Trigger:   "webhook",
			Workbook:  wb,
			SheetBlocks: map[string][]syncpkg.SheetBlockConfig{
				"LU_ADHK": {{
					HeaderRow: 2, DataStartRow: 3, DataEndRow: 8,
					CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
					Scheme: domain.SchemePDRBLU, PriceBasis: domain.PriceBasisADHK, DefaultMeasure: "nilai",
				}},
			},
			ValidationOptions: syncpkg.ValidationOptions{
				Classifications: standardClassifications(),
			},
		})
		if err != nil {
			t.Fatalf("Execute FIX-03 err: %v", err)
		}
		if res.Status != syncpkg.SyncStatusFailedValidation {
			t.Fatalf("FIX-03 status = %s, want FAILED_VALIDATION", res.Status)
		}
		if len(notif.events) == 0 {
			t.Fatalf("expected Telegram alert on FAILED_VALIDATION")
		}
		recordCovered(res.Issues)

		gotRules := collectRuleCodes(res.Issues)
		wantRules := []domain.RuleCode{
			domain.RuleCellError,
			domain.RuleFormulaNoCachedValue,
			domain.RuleNumericRequired,
			domain.RuleUnknownClassification,
			domain.RuleDuplicateObservationKey,
			domain.RuleNegativeNotAllowed,
		}
		for _, code := range wantRules {
			if !gotRules[code] {
				t.Errorf("FIX-03 missing rule_code %s; got=%+v", code, res.Issues)
			}
		}

		gotRefs := collectCellRefs(res.Issues)
		wantRefs := []string{
			"'LU_ADHK'!A4",
			"'LU_ADHK'!C5",
			"'LU_ADHK'!D5",
			"'LU_ADHK'!E5",
			"'LU_ADHK'!D6",
			"'LU_ADHK'!C7",
			"'LU_ADHK'!D7",
			"'LU_ADHK'!A8",
		}
		for _, ref := range wantRefs {
			if !gotRefs[ref] {
				t.Errorf("FIX-03 missing exact cell ref %s; got=%v", ref, gotRefs)
			}
		}
	})

	// 4. FIX-04-MATH-CROSSCHECK.xlsx -> 6 rule_codes
	t.Run("FIX-04-MATH-CROSSCHECK catches all 6 math and growth crosscheck rules", func(t *testing.T) {
		wb, err := syncpkg.ExtractXLSXFile(context.Background(), fixturePath(t, "FIX-04-MATH-CROSSCHECK.xlsx"))
		if err != nil {
			t.Fatalf("ExtractXLSXFile FIX-04: %v", err)
		}

		coord := &syncpkg.Coordinator{
			Locker:    syncpkg.NewMemorySourceLocker(nil),
			Publisher: newMemoryPublisher(),
		}
		res, err := coord.Execute(context.Background(), syncpkg.SyncRequest{
			RunID:     "run-fix04",
			SourceKey: "src_synthetic_math",
			Trigger:   "webhook",
			Workbook:  wb,
			SheetBlocks: map[string][]syncpkg.SheetBlockConfig{
				"LU_ADHK": {{
					HeaderRow: 2, DataStartRow: 3, DataEndRow: 7,
					CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
					Scheme: domain.SchemePDRBLU, PriceBasis: domain.PriceBasisADHK, DefaultMeasure: "nilai",
				}},
				"LU_DIST": {{
					HeaderRow: 2, DataStartRow: 3, DataEndRow: 5,
					CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
					Scheme: domain.SchemePDRBLU, PriceBasis: domain.PriceBasisADHB, DefaultMeasure: "distribusi",
				}},
				"LU_GROWTH": {{
					HeaderRow: 2, DataStartRow: 3, DataEndRow: 3,
					CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
					Scheme: domain.SchemePDRBLU, PriceBasis: domain.PriceBasisADHK, DefaultMeasure: "nilai",
				}},
			},
			ValidationOptions: syncpkg.ValidationOptions{
				Classifications:        standardClassifications(),
				GrowthMismatchSeverity: syncpkg.SeverityError,
			},
		})
		if err != nil {
			t.Fatalf("Execute FIX-04 err: %v", err)
		}
		if res.Status != syncpkg.SyncStatusFailedValidation {
			t.Fatalf("FIX-04 status = %s, want FAILED_VALIDATION", res.Status)
		}
		recordCovered(res.Issues)

		gotRules := collectRuleCodes(res.Issues)
		wantRules := []domain.RuleCode{
			domain.RuleAggregateSumMismatch,
			domain.RuleSubcategorySumMismatch,
			domain.RuleDistributionSumMismatch,
			domain.RuleGrowthYoYCrosscheckMismatch,
			domain.RuleGrowthQtQCrosscheckMismatch,
			domain.RuleGrowthCtCCrosscheckMismatch,
		}
		for _, code := range wantRules {
			if !gotRules[code] {
				t.Errorf("FIX-04 missing rule_code %s; got=%+v", code, res.Issues)
			}
		}
	})

	// 5. FIX-05-ANOMALY-PERF.xlsx -> 3 anomaly rule_codes -> NEEDS_REVIEW
	t.Run("FIX-05-ANOMALY-PERF catches all 3 anomaly warnings and holds NEEDS_REVIEW", func(t *testing.T) {
		wb, err := syncpkg.ExtractXLSXFile(context.Background(), fixturePath(t, "FIX-05-ANOMALY-PERF.xlsx"))
		if err != nil {
			t.Fatalf("ExtractXLSXFile FIX-05: %v", err)
		}

		pub := newMemoryPublisher()
		notif := &stubNotifier{}
		coord := &syncpkg.Coordinator{
			Locker:    syncpkg.NewMemorySourceLocker(nil),
			Publisher: pub,
			Notifier:  notif,
		}

		baselineVal := map[string]float64{
			syncpkg.BaselineKey(domain.Observation{
				ClassificationScheme: domain.SchemePDRBLU,
				ClassificationCode:   "A",
				Period:               domain.Period{Year: 2024, Quarter: 4},
				PriceBasis:           domain.PriceBasisADHK,
				Measure:              "nilai",
			}): 100.0,
		}

		res, err := coord.Execute(context.Background(), syncpkg.SyncRequest{
			RunID:     "run-fix05",
			SourceKey: "src_synthetic_anomaly",
			Trigger:   "webhook",
			Workbook:  wb,
			SheetBlocks: map[string][]syncpkg.SheetBlockConfig{
				"LU_ADHK": {{
					HeaderRow: 2, DataStartRow: 3, DataEndRow: 6,
					CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
					Scheme: domain.SchemePDRBLU, PriceBasis: domain.PriceBasisADHK, DefaultMeasure: "nilai",
				}},
			},
			ValidationOptions: syncpkg.ValidationOptions{
				Classifications:         standardClassifications(),
				BaselineRowCount:        68, // 17 sektor x 4 triwulan pada versi aktif sebelumnya
				BaselineHistoricalValue: baselineVal,
			},
		})
		if err != nil {
			t.Fatalf("Execute FIX-05 err: %v", err)
		}
		if res.VersionStatus != syncpkg.VersionStatusNeedsReview {
			t.Fatalf("FIX-05 version status = %s, want NEEDS_REVIEW; issues=%+v", res.VersionStatus, res.Issues)
		}
		if len(notif.events) == 0 {
			t.Fatalf("expected Telegram alert for NEEDS_REVIEW anomaly")
		}
		recordCovered(res.Issues)

		gotRules := collectRuleCodes(res.Issues)
		wantRules := []domain.RuleCode{
			domain.RulePeriodGapDetected,
			domain.RuleRowCountDeltaAnomaly,
			domain.RuleHistoricalOutlierSpike,
		}
		for _, code := range wantRules {
			if !gotRules[code] {
				t.Errorf("FIX-05 missing rule_code %s; got=%+v", code, res.Issues)
			}
		}
	})

	if len(covered) != 20 {
		t.Fatalf("total covered rule_codes = %d, want 20; covered=%v", len(covered), covered)
	}
}

func TestConcurrentWebhookCoalescingAndSIGTERM(t *testing.T) {
	t.Parallel()

	t.Run("5 concurrent runs coalesce to 1 active execution with 0 duplicate versions", func(t *testing.T) {
		t.Parallel()

		wb, err := syncpkg.ExtractXLSXFile(context.Background(), fixturePath(t, "FIX-01-CLEAN.xlsx"))
		if err != nil {
			t.Fatalf("extract FIX-01: %v", err)
		}

		pub := newMemoryPublisher()
		coord := &syncpkg.Coordinator{
			Locker:    syncpkg.NewMemorySourceLocker(nil),
			Publisher: pub,
		}

		started := make(chan struct{})
		release := make(chan struct{})
		var loadCount atomic.Int32

		const workers = 5
		results := make([]syncpkg.SyncResult, workers)
		var wg gosync.WaitGroup
		wg.Add(workers)

		for i := range workers {
			go func(idx int) {
				defer wg.Done()
				res, _ := coord.Execute(context.Background(), syncpkg.SyncRequest{
					RunID:     fmt.Sprintf("run-concurrent-%d", idx),
					SourceKey: "src_synthetic_clean",
					Trigger:   "webhook",
					LoadWorkbookFn: func(_ context.Context) (*syncpkg.RawWorkbook, error) {
						if loadCount.Add(1) == 1 {
							close(started)
						}
						<-release
						return wb, nil
					},
					SheetBlocks: map[string][]syncpkg.SheetBlockConfig{
						"LU_ADHB": {{
							HeaderRow: 2, DataStartRow: 3, DataEndRow: 20,
							CodeCol: "A", LabelCol: "B", DefaultRegionCode: "7300",
							Scheme: domain.SchemePDRBLU, PriceBasis: domain.PriceBasisADHB, DefaultMeasure: "nilai",
						}},
					},
					ValidationOptions: syncpkg.ValidationOptions{
						Classifications: standardClassifications(),
					},
				})
				results[idx] = res
			}(i)
		}

		<-started
		time.Sleep(30 * time.Millisecond)
		close(release)
		wg.Wait()

		successCount := 0
		coalescedCount := 0
		for _, r := range results {
			if r.Status == syncpkg.SyncStatusSuccess {
				successCount++
			} else if r.CoalescedWith != "" {
				coalescedCount++
			}
		}

		if successCount != 1 {
			t.Fatalf("successCount = %d, want 1; results=%+v", successCount, results)
		}
		if coalescedCount != workers-1 {
			t.Fatalf("coalescedCount = %d, want %d", coalescedCount, workers-1)
		}
		if len(pub.published) != 1 {
			t.Fatalf("published versions = %d, want 1", len(pub.published))
		}
	})

	t.Run("SIGTERM / context cancel mid-run marks INTERRUPTED and releases lock", func(t *testing.T) {
		t.Parallel()

		locker := syncpkg.NewMemorySourceLocker(nil)
		pub := newMemoryPublisher()
		coord := &syncpkg.Coordinator{
			Locker:    locker,
			Publisher: pub,
		}

		ctx, cancel := context.WithCancel(context.Background())
		res, err := coord.Execute(ctx, syncpkg.SyncRequest{
			RunID:     "run-sigterm-1",
			SourceKey: "src_synthetic_clean",
			Trigger:   "cron",
			LoadWorkbookFn: func(loadCtx context.Context) (*syncpkg.RawWorkbook, error) {
				cancel()
				return nil, loadCtx.Err()
			},
		})
		if !errors.Is(err, context.Canceled) {
			t.Fatalf("expected context.Canceled, got %v", err)
		}
		if res.Status != syncpkg.SyncStatusInterrupted {
			t.Fatalf("status = %s, want INTERRUPTED", res.Status)
		}

		// Lock wajib dilepas segera sehingga run berikutnya dapat berjalan.
		acquired, _ := locker.Acquire("src_synthetic_clean", "run-after-sigterm", time.Minute)
		if !acquired {
			t.Fatal("expected lock to be released after INTERRUPTED")
		}
		locker.Release("src_synthetic_clean", "run-after-sigterm")
	})
}

func TestEmbargoScheduledAndHTTPRevalidatorRetry(t *testing.T) {
	t.Parallel()

	fixedNow := time.Date(2026, 5, 1, 10, 0, 0, 0, time.UTC)

	t.Run("future jadwal_rilis publishes as SCHEDULED without immediate revalidate", func(t *testing.T) {
		t.Parallel()

		wb, err := syncpkg.ExtractXLSXFile(context.Background(), fixturePath(t, "FIX-01-CLEAN.xlsx"))
		if err != nil {
			t.Fatalf("extract: %v", err)
		}
		// Ubah jadwal_rilis di salinan _SINERGI menjadi masa depan
		sh := wb.Sheets["_SINERGI"]
		sh.Rows = append(sh.Rows, []syncpkg.RawCell{
			{Col: "A", Row: 99, Value: "jadwal_rilis"},
			{Col: "B", Row: 99, Value: "2026-05-05T11:00:00+08:00"},
		})

		pub := newMemoryPublisher()
		reval := &stubRevalidator{}
		coord := &syncpkg.Coordinator{
			Locker:      syncpkg.NewMemorySourceLocker(func() time.Time { return fixedNow }),
			Publisher:   pub,
			Revalidator: reval,
			NowFn:       func() time.Time { return fixedNow },
		}

		res, err := coord.Execute(context.Background(), syncpkg.SyncRequest{
			RunID:     "run-embargo",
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
			RevalidateTags:    []string{"home"},
		})
		if err != nil {
			t.Fatalf("Execute embargo err: %v", err)
		}
		if res.VersionStatus != syncpkg.VersionStatusScheduled {
			t.Fatalf("VersionStatus = %s, want SCHEDULED", res.VersionStatus)
		}
		if len(reval.calls) != 0 {
			t.Fatalf("embargo SCHEDULED must not trigger immediate revalidation, got %d calls", len(reval.calls))
		}
	})

	t.Run("HTTPRevalidator retries 3 times on 5xx and succeeds on 3rd attempt", func(t *testing.T) {
		t.Parallel()

		revalKey := t.Name() + "-bearer"
		var attempts atomic.Int32
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Authorization") != "Bearer "+revalKey {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			n := attempts.Add(1)
			if n < 3 {
				w.WriteHeader(http.StatusBadGateway)
				return
			}
			w.WriteHeader(http.StatusOK)
		}))
		defer srv.Close()

		reval := &syncpkg.HTTPRevalidator{
			Endpoint: srv.URL,
			Secret:   revalKey,
			Client:   srv.Client(),
		}

		err := syncpkg.RetryWithBackoff(context.Background(), 3, time.Millisecond, func(rctx context.Context) error {
			return reval.Revalidate(rctx, []string{"home", "dataset:pdrb-lu"})
		})
		if err != nil {
			t.Fatalf("Revalidate failed after retries: %v", err)
		}
		if got := attempts.Load(); got != 3 {
			t.Fatalf("attempts = %d, want 3", got)
		}
	})
}

func TestStreamingExtractorLimitsAndRetryBackoff(t *testing.T) {
	t.Parallel()

	t.Run("rejects workbook larger than 20 MB limit", func(t *testing.T) {
		t.Parallel()
		oversized := bytes.NewReader(make([]byte, syncpkg.MaxWorkbookBytes+1))
		_, err := syncpkg.ExtractXLSXStream(context.Background(), oversized, syncpkg.MaxWorkbookBytes)
		if !errors.Is(err, syncpkg.ErrWorkbookTooLarge) {
			t.Fatalf("err = %v, want ErrWorkbookTooLarge", err)
		}
	})

	t.Run("streams synthetic multi-thousand row workbook well under 150 MB heap", func(t *testing.T) {
		t.Parallel()

		f := excelize.NewFile()
		defer func() { _ = f.Close() }()
		sheet := f.GetSheetName(0)
		_ = f.SetSheetName(sheet, "BIG_DATA")

		sw, err := f.NewStreamWriter("BIG_DATA")
		if err != nil {
			t.Fatalf("NewStreamWriter: %v", err)
		}
		if err := sw.SetRow("A1", []any{"Kode", "Uraian", "2023", "2024", "2025"}); err != nil {
			t.Fatalf("SetRow header: %v", err)
		}
		for i := 2; i <= 5001; i++ {
			row := []any{fmt.Sprintf("K%04d", i), "Sektor Sintetis", float64(i), float64(i) * 1.05, float64(i) * 1.10}
			if err := sw.SetRow(fmt.Sprintf("A%d", i), row); err != nil {
				t.Fatalf("SetRow %d: %v", i, err)
			}
		}
		if err := sw.Flush(); err != nil {
			t.Fatalf("Flush: %v", err)
		}

		buf, err := f.WriteToBuffer()
		if err != nil {
			t.Fatalf("WriteToBuffer: %v", err)
		}

		runtime.GC()
		var before, after runtime.MemStats
		runtime.ReadMemStats(&before)

		wb, err := syncpkg.ExtractXLSXStream(context.Background(), bytes.NewReader(buf.Bytes()), syncpkg.MaxWorkbookBytes)
		if err != nil {
			t.Fatalf("ExtractXLSXStream: %v", err)
		}

		runtime.ReadMemStats(&after)
		if gotRows := len(wb.Sheets["BIG_DATA"].Rows); gotRows != 5001 {
			t.Fatalf("rows = %d, want 5001", gotRows)
		}
		if after.HeapAlloc > 150*1024*1024 {
			t.Fatalf("HeapAlloc = %d bytes, exceeds 150 MB limit", after.HeapAlloc)
		}
	})

	t.Run("RetryWithBackoff retries transient error and succeeds", func(t *testing.T) {
		t.Parallel()
		calls := 0
		err := syncpkg.RetryWithBackoff(context.Background(), 3, time.Millisecond, func(_ context.Context) error {
			calls++
			if calls < 3 {
				return errors.New("429 rate limited")
			}
			return nil
		})
		if err != nil {
			t.Fatalf("RetryWithBackoff err: %v", err)
		}
		if calls != 3 {
			t.Fatalf("calls = %d, want 3", calls)
		}
	})

	t.Run("ClassificationMatcher supports exact, alias, and fuzzy Levenshtein >= 0.88", func(t *testing.T) {
		t.Parallel()
		matcher := syncpkg.NewClassificationMatcher(standardClassifications())

		if ref, ok := matcher.Match(domain.SchemePDRBKabKota, "", "Kab. Kepulauan Selayar"); !ok || ref.Code != "7301" {
			t.Fatalf("alias match failed: ok=%v ref=%+v", ok, ref)
		}
		if ref, ok := matcher.Match(domain.SchemePDRBKabKota, "", "Kota Makasar"); !ok || ref.Code != "7371" {
			t.Fatalf("fuzzy match >=0.88 failed: ok=%v ref=%+v", ok, ref)
		}
		if _, ok := matcher.Match(domain.SchemePDRBLU, "ZZ", "Sektor Tidak Dikenal"); ok {
			t.Fatal("expected unknown classification to not match")
		}
	})
}
