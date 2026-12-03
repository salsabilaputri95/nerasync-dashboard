package sync

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"nerasync-dashboard/services/api/internal/domain"
)

// IssueSeverity merepresentasikan tingkat keparahan temuan validasi.
type IssueSeverity string

const (
	SeverityError   IssueSeverity = "error"
	SeverityWarning IssueSeverity = "warning"
	SeverityInfo    IssueSeverity = "info"
)

// ValidationIssue menyimpan satu isu validasi beserta koordinat sel eksak ('Sheet'!Cell).
type ValidationIssue struct {
	Severity  IssueSeverity   `json:"severity"`
	RuleCode  domain.RuleCode `json:"rule_code"`
	SheetName string          `json:"sheet_name"`
	CellRef   string          `json:"cell_ref"`
	Message   string          `json:"message"`
}

// SinergiMeta berisi metadata kontrol yang dibaca dari sheet _SINERGI.
type SinergiMeta struct {
	SourceKey       string
	StatusPublikasi string
	PeriodeRilis    string
	JadwalRilis     string
	CatatanRilis    string
	PublishedSheets []string
}

// ClassificationRef mendefinisikan satu simpul referensi klasifikasi untuk pencocokan nama/kode.
type ClassificationRef struct {
	Scheme        domain.ClassificationScheme
	Code          string
	ParentCode    string
	Name          string
	Level         int
	AllowNegative bool
	Aliases       []string
}

// SheetBlockConfig memetakan satu tabel (atau satu blok tabel bertumpuk) di dalam sheet.
type SheetBlockConfig struct {
	HeaderRow           int // 1-based row number of column headers
	DataStartRow        int // 1-based first data row
	DataEndRow          int // 1-based last data row (0 = sampai baris kosong/akhir sheet)
	CodeCol             string
	LabelCol            string
	DefaultRegionCode   string
	Scheme              domain.ClassificationScheme
	PriceBasis          domain.PriceBasis
	DefaultMeasure      string
	ExpectedHeaderSig   string   // opsional: SHA-256 64-hex untuk deteksi schema drift
	ExpectedHeaders     []string // opsional: daftar header terpetakan yang diharapkan
	IgnoreExtraUnmapped bool
}

// MappedObservation membungkus domain.Observation beserta metadata asal sel untuk validasi & error report.
type MappedObservation struct {
	Observation domain.Observation
	SheetName   string
	CellRef     string
}

var (
	reQuarterHeader = regexp.MustCompile(`^(\d{4})-TW([1-4])(\*\*|\*|r)?(?:_(YOY|QTQ|CTC))?$`)
	reYearHeader    = regexp.MustCompile(`^(\d{4})(?:\.0+)?(\*\*|\*|r)?$`)
)

// ParseSinergiSheet membaca metadata kontrol dari sheet _SINERGI (Kolom A=Kunci, Kolom B=Nilai).
func ParseSinergiSheet(wb *RawWorkbook) (SinergiMeta, bool) {
	sh, ok := wb.Sheets["_SINERGI"]
	if !ok {
		return SinergiMeta{}, false
	}

	kv := make(map[string]string)
	for _, row := range sh.Rows {
		var k, v string
		for _, c := range row {
			switch c.Col {
			case "A":
				k = strings.ToLower(strings.TrimSpace(c.Value))
			case "B":
				v = strings.TrimSpace(c.Value)
			}
		}
		if k != "" {
			kv[k] = v
		}
	}

	var sheets []string
	if raw := kv["sheet_dipublikasikan"]; raw != "" {
		for _, part := range strings.Split(raw, ",") {
			if t := strings.TrimSpace(part); t != "" {
				sheets = append(sheets, t)
			}
		}
	}

	return SinergiMeta{
		SourceKey:       kv["source_key"],
		StatusPublikasi: kv["status_publikasi"],
		PeriodeRilis:    kv["periode_rilis"],
		JadwalRilis:     kv["jadwal_rilis"],
		CatatanRilis:    kv["catatan_rilis"],
		PublishedSheets: sheets,
	}, true
}

// ValidateGatekeeper menegakkan aturan fail-closed pada _SINERGI (STATUS_NOT_PUBLISHED,
// SOURCE_KEY_MISMATCH, SHEET_MISSING).
func ValidateGatekeeper(wb *RawWorkbook, meta SinergiMeta, expectedSourceKey string, isDryRun bool) []ValidationIssue {
	var issues []ValidationIssue

	if !isDryRun && !strings.EqualFold(strings.TrimSpace(meta.StatusPublikasi), "Published") {
		issues = append(issues, ValidationIssue{
			Severity:  SeverityError,
			RuleCode:  domain.RuleStatusNotPublished,
			SheetName: "_SINERGI",
			CellRef:   "'_SINERGI'!B2",
			Message:   fmt.Sprintf("status_publikasi adalah %q, wajib 'Published' untuk publikasi.", meta.StatusPublikasi),
		})
	}

	if expectedSourceKey != "" && strings.TrimSpace(meta.SourceKey) != expectedSourceKey {
		issues = append(issues, ValidationIssue{
			Severity:  SeverityError,
			RuleCode:  domain.RuleSourceKeyMismatch,
			SheetName: "_SINERGI",
			CellRef:   "'_SINERGI'!B1",
			Message:   fmt.Sprintf("source_key %q tidak cocok dengan sumber target %q.", meta.SourceKey, expectedSourceKey),
		})
	}

	for _, sheetName := range meta.PublishedSheets {
		if _, exists := wb.Sheets[sheetName]; !exists {
			issues = append(issues, ValidationIssue{
				Severity:  SeverityError,
				RuleCode:  domain.RuleSheetMissing,
				SheetName: "_SINERGI",
				CellRef:   "'_SINERGI'!B6",
				Message:   fmt.Sprintf("Sheet %q pada sheet_dipublikasikan tidak ditemukan di workbook.", sheetName),
			})
		}
	}

	return issues
}

// ComputeHeaderSignature menghasilkan SHA-256 deterministik atas kolom header terpetakan.
func ComputeHeaderSignature(headers []string) string {
	normalized := make([]string, 0, len(headers))
	for _, h := range headers {
		t := strings.ToLower(strings.TrimSpace(h))
		if t != "" {
			normalized = append(normalized, t)
		}
	}
	sum := sha256.Sum256([]byte(strings.Join(normalized, "|")))
	return hex.EncodeToString(sum[:])
}

// ParsePeriodHeader mengenali header tahunan ("2024", "2024.0") maupun triwulanan
// ("2025-TW3*", "2025-TW4**", "2024-TW4r", "2025-TW2_YOY").
func ParsePeriodHeader(raw string) (domain.Period, domain.FigureStatus, string, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return domain.Period{}, "", "", false
	}

	if m := reQuarterHeader.FindStringSubmatch(trimmed); m != nil {
		yr, _ := strconv.Atoi(m[1])
		q, _ := strconv.Atoi(m[2])
		status := parseFigureMarker(m[3])
		measure := ""
		if m[4] != "" {
			measure = strings.ToLower(m[4])
		}
		return domain.Period{Year: yr, Quarter: q}, status, measure, true
	}

	if m := reYearHeader.FindStringSubmatch(trimmed); m != nil {
		yr, _ := strconv.Atoi(m[1])
		status := parseFigureMarker(m[2])
		return domain.Period{Year: yr, Quarter: 0}, status, "", true
	}

	return domain.Period{}, "", "", false
}

func parseFigureMarker(marker string) domain.FigureStatus {
	switch marker {
	case "*":
		return domain.FigureStatusSementara
	case "**":
		return domain.FigureStatusSangatSementara
	case "r":
		return domain.FigureStatusRevisi
	default:
		return domain.FigureStatusTetap
	}
}

// ClassificationMatcher mencocokkan kode, nama, alias, atau fuzzy similarity >= 0.88.
type ClassificationMatcher struct {
	byScheme map[domain.ClassificationScheme][]ClassificationRef
}

// NewClassificationMatcher membangun matcher dari kamus klasifikasi.
func NewClassificationMatcher(refs []ClassificationRef) *ClassificationMatcher {
	byScheme := make(map[domain.ClassificationScheme][]ClassificationRef)
	for _, r := range refs {
		byScheme[r.Scheme] = append(byScheme[r.Scheme], r)
	}
	return &ClassificationMatcher{byScheme: byScheme}
}

// Match mencari klasifikasi berdasarkan kode atau label (exact -> alias -> fuzzy >= 0.88).
func (m *ClassificationMatcher) Match(scheme domain.ClassificationScheme, code, label string) (ClassificationRef, bool) {
	refs := m.byScheme[scheme]
	normCode := strings.ToUpper(strings.TrimSpace(code))
	normLabel := normalizeLabel(label)

	// 1. Exact code match
	if normCode != "" {
		for _, r := range refs {
			if strings.ToUpper(r.Code) == normCode {
				return r, true
			}
		}
	}

	// 2. Exact name or alias match
	if normLabel != "" {
		for _, r := range refs {
			if normalizeLabel(r.Name) == normLabel {
				return r, true
			}
			for _, al := range r.Aliases {
				if normalizeLabel(al) == normLabel {
					return r, true
				}
			}
		}

		// 3. Fuzzy similarity >= 0.88 (Levenshtein normalized)
		var best ClassificationRef
		bestScore := 0.0
		for _, r := range refs {
			score := normalizedSimilarity(normLabel, normalizeLabel(r.Name))
			if score > bestScore {
				bestScore = score
				best = r
			}
			for _, al := range r.Aliases {
				s := normalizedSimilarity(normLabel, normalizeLabel(al))
				if s > bestScore {
					bestScore = s
					best = r
				}
			}
		}
		if bestScore >= 0.88 {
			return best, true
		}
	}

	return ClassificationRef{}, false
}

func normalizeLabel(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	s = strings.Join(strings.Fields(s), " ")
	return s
}

func normalizedSimilarity(a, b string) float64 {
	if a == b {
		return 1.0
	}
	ra, rb := []rune(a), []rune(b)
	maxLen := len(ra)
	if len(rb) > maxLen {
		maxLen = len(rb)
	}
	if maxLen == 0 {
		return 1.0
	}
	dist := levenshtein(ra, rb)
	return 1.0 - (float64(dist) / float64(maxLen))
}

func levenshtein(a, b []rune) int {
	if len(a) == 0 {
		return len(b)
	}
	if len(b) == 0 {
		return len(a)
	}
	prev := make([]int, len(b)+1)
	curr := make([]int, len(b)+1)
	for j := range prev {
		prev[j] = j
	}
	for i := 1; i <= len(a); i++ {
		curr[0] = i
		for j := 1; j <= len(b); j++ {
			cost := 0
			if a[i-1] != b[j-1] {
				cost = 1
			}
			del := prev[j] + 1
			ins := curr[j-1] + 1
			sub := prev[j-1] + cost
			curr[j] = min(del, min(ins, sub))
		}
		prev, curr = curr, prev
	}
	return prev[len(b)]
}

type periodColumn struct {
	col     string
	header  string
	period  domain.Period
	status  domain.FigureStatus
	measure string
}

// MapSheetBlock melakukan unpivot wide->long pada satu blok tabel, mendeteksi schema drift,
// extra unmapped columns, error sel, rumus tanpa cached value, unknown classification,
// numeric required, duplicate observation key, dan melewati sel/periode kosong.
func MapSheetBlock(
	sheet *RawSheet,
	cfg SheetBlockConfig,
	matcher *ClassificationMatcher,
) ([]MappedObservation, []ValidationIssue) {
	var observations []MappedObservation
	var issues []ValidationIssue

	rowByNum := make(map[int][]RawCell, len(sheet.Rows))
	maxRow := 0
	for _, r := range sheet.Rows {
		if len(r) == 0 {
			continue
		}
		rnum := r[0].Row
		rowByNum[rnum] = r
		if rnum > maxRow {
			maxRow = rnum
		}
	}

	headerCells := rowByNum[cfg.HeaderRow]
	if len(headerCells) == 0 {
		issues = append(issues, ValidationIssue{
			Severity:  SeverityError,
			RuleCode:  domain.RuleHeaderSignatureMismatch,
			SheetName: sheet.Name,
			CellRef:   fmt.Sprintf("'%s'!A%d", sheet.Name, cfg.HeaderRow),
			Message:   fmt.Sprintf("Baris header %d kosong pada sheet %q.", cfg.HeaderRow, sheet.Name),
		})
		return nil, issues
	}

	var mappedHeaders []string
	var periodCols []periodColumn
	for _, cell := range headerCells {
		if cell.Col == cfg.CodeCol || cell.Col == cfg.LabelCol {
			mappedHeaders = append(mappedHeaders, cell.Value)
			continue
		}
		if p, st, explicitMeasure, ok := ParsePeriodHeader(cell.Value); ok {
			mappedHeaders = append(mappedHeaders, cell.Value)
			m := cfg.DefaultMeasure
			if explicitMeasure != "" {
				m = explicitMeasure
			}
			periodCols = append(periodCols, periodColumn{
				col:     cell.Col,
				header:  cell.Value,
				period:  p,
				status:  st,
				measure: m,
			})
			continue
		}
		if strings.TrimSpace(cell.Value) != "" {
			issues = append(issues, ValidationIssue{
				Severity:  SeverityInfo,
				RuleCode:  domain.RuleExtraUnmappedColumn,
				SheetName: sheet.Name,
				CellRef:   fmt.Sprintf("'%s'!%s", sheet.Name, cell.Ref),
				Message:   fmt.Sprintf("Kolom %q tidak terpetakan; diabaikan tanpa memblokir sinkronisasi.", cell.Value),
			})
		}
	}

	if cfg.ExpectedHeaderSig != "" {
		actualSig := ComputeHeaderSignature(mappedHeaders)
		if actualSig != cfg.ExpectedHeaderSig {
			issues = append(issues, ValidationIssue{
				Severity:  SeverityError,
				RuleCode:  domain.RuleHeaderSignatureMismatch,
				SheetName: sheet.Name,
				CellRef:   fmt.Sprintf("'%s'!A%d", sheet.Name, cfg.HeaderRow),
				Message:   fmt.Sprintf("Header signature berubah (schema drift): aktual=%s, ekspektasi=%s, header=[%s].", actualSig[:12], cfg.ExpectedHeaderSig[:12], strings.Join(mappedHeaders, ", ")),
			})
		}
	}

	endRow := cfg.DataEndRow
	if endRow == 0 || endRow > maxRow {
		endRow = maxRow
	}

	type obsKey struct {
		region  string
		year    int
		quarter int
		basis   domain.PriceBasis
		code    string
		measure string
	}
	seenKeys := make(map[obsKey]string)
	seenRowClass := make(map[string]string)

	for rnum := cfg.DataStartRow; rnum <= endRow; rnum++ {
		cells := rowByNum[rnum]
		if len(cells) == 0 {
			if cfg.DataEndRow == 0 {
				break // akhir blok tabel bertumpuk
			}
			continue
		}

		cellByCol := make(map[string]RawCell, len(cells))
		for _, c := range cells {
			cellByCol[c.Col] = c
		}

		codeVal := ""
		if cfg.CodeCol != "" {
			codeVal = cellByCol[cfg.CodeCol].Value
		}
		labelVal := ""
		if cfg.LabelCol != "" {
			labelVal = cellByCol[cfg.LabelCol].Value
		}
		if strings.TrimSpace(codeVal) == "" && strings.TrimSpace(labelVal) == "" {
			if cfg.DataEndRow == 0 {
				break
			}
			continue
		}

		cls, matched := matcher.Match(cfg.Scheme, codeVal, labelVal)
		if !matched {
			refCol := cfg.CodeCol
			if refCol == "" {
				refCol = cfg.LabelCol
			}
			issues = append(issues, ValidationIssue{
				Severity:  SeverityError,
				RuleCode:  domain.RuleUnknownClassification,
				SheetName: sheet.Name,
				CellRef:   fmt.Sprintf("'%s'!%s%d", sheet.Name, refCol, rnum),
				Message:   fmt.Sprintf("Klasifikasi tidak dikenali (kode=%q, label=%q) pada skema %s.", codeVal, labelVal, cfg.Scheme),
			})
			continue
		}

		regionCode := cfg.DefaultRegionCode
		if cfg.Scheme == domain.SchemePDRBKabKota {
			regionCode = cls.Code
		}
		if regionCode == "" {
			regionCode = "7300"
		}

		refCol := cfg.CodeCol
		if refCol == "" {
			refCol = cfg.LabelCol
		}
		rowClassKey := fmt.Sprintf("%s|%s", regionCode, cls.Code)
		rowRef := fmt.Sprintf("'%s'!%s%d", sheet.Name, refCol, rnum)
		if prevRowRef, dupRow := seenRowClass[rowClassKey]; dupRow {
			issues = append(issues, ValidationIssue{
				Severity:  SeverityError,
				RuleCode:  domain.RuleDuplicateObservationKey,
				SheetName: sheet.Name,
				CellRef:   rowRef,
				Message:   fmt.Sprintf("Baris klasifikasi duplikat (%s/%s); sudah terdefinisi pada %s.", regionCode, cls.Code, prevRowRef),
			})
			continue
		}
		seenRowClass[rowClassKey] = rowRef

		for _, pc := range periodCols {
			cell, exists := cellByCol[pc.col]
			if !exists {
				continue // skip empty cell / empty period
			}
			fullRef := fmt.Sprintf("'%s'!%s", sheet.Name, cell.Ref)

			if cell.IsError {
				issues = append(issues, ValidationIssue{
					Severity:  SeverityError,
					RuleCode:  domain.RuleCellError,
					SheetName: sheet.Name,
					CellRef:   fullRef,
					Message:   fmt.Sprintf("Sel mengandung galat spreadsheet %q.", cell.Value),
				})
				continue
			}

			if cell.FormulaNoCachedValue {
				issues = append(issues, ValidationIssue{
					Severity:  SeverityError,
					RuleCode:  domain.RuleFormulaNoCachedValue,
					SheetName: sheet.Name,
					CellRef:   fullRef,
					Message:   "Sel rumus tidak memiliki cached value; simpan ulang file Excel setelah kalkulasi.",
				})
				continue
			}

			raw := strings.TrimSpace(cell.Value)
			if raw == "" || raw == "-" || strings.EqualFold(raw, "n/a") {
				continue // skip empty cell & empty year/period
			}

			num, err := parseStrictFloat(raw)
			if err != nil {
				issues = append(issues, ValidationIssue{
					Severity:  SeverityError,
					RuleCode:  domain.RuleNumericRequired,
					SheetName: sheet.Name,
					CellRef:   fullRef,
					Message:   fmt.Sprintf("Nilai %q bukan angka valid.", raw),
				})
				continue
			}

			k := obsKey{
				region:  regionCode,
				year:    pc.period.Year,
				quarter: pc.period.Quarter,
				basis:   cfg.PriceBasis,
				code:    cls.Code,
				measure: pc.measure,
			}
			if prevRef, dup := seenKeys[k]; dup {
				issues = append(issues, ValidationIssue{
					Severity:  SeverityError,
					RuleCode:  domain.RuleDuplicateObservationKey,
					SheetName: sheet.Name,
					CellRef:   fullRef,
					Message:   fmt.Sprintf("Duplikat kunci observasi (%s %s %s); sudah muncul pada %s.", cls.Code, pc.period.Label(), pc.measure, prevRef),
				})
				continue
			}
			seenKeys[k] = fullRef

			val := domain.Round4(num)
			observations = append(observations, MappedObservation{
				Observation: domain.Observation{
					RegionCode:           regionCode,
					Period:               pc.period,
					PriceBasis:           cfg.PriceBasis,
					ClassificationScheme: cfg.Scheme,
					ClassificationCode:   cls.Code,
					Measure:              pc.measure,
					Value:                &val,
					FigureStatus:         pc.status,
					IsDerived:            false,
				},
				SheetName: sheet.Name,
				CellRef:   fullRef,
			})
		}
	}

	sort.Slice(issues, func(i, j int) bool {
		if issues[i].SheetName != issues[j].SheetName {
			return issues[i].SheetName < issues[j].SheetName
		}
		return issues[i].CellRef < issues[j].CellRef
	})

	return observations, issues
}

func parseStrictFloat(raw string) (float64, error) {
	// Tolak format ambigu bertitik ganda seperti "1.110.72".
	if strings.Count(raw, ".") > 1 {
		return 0, fmt.Errorf("ambiguous decimal format: %q", raw)
	}
	return strconv.ParseFloat(raw, 64)
}
