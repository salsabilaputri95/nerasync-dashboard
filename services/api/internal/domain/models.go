package domain

import (
	"fmt"
	"sort"
)

// PriceBasis merepresentasikan basis harga PDRB.
type PriceBasis string

const (
	PriceBasisADHB     PriceBasis = "ADHB"
	PriceBasisADHK     PriceBasis = "ADHK"
	PriceBasisImplisit PriceBasis = "IMPLISIT"
	PriceBasisNA       PriceBasis = "NA"
)

// FigureStatus merepresentasikan status angka statistik BPS.
type FigureStatus string

const (
	FigureStatusTetap           FigureStatus = "tetap"
	FigureStatusSementara       FigureStatus = "sementara"
	FigureStatusSangatSementara FigureStatus = "sangat_sementara"
	FigureStatusRevisi          FigureStatus = "revisi"
)

// ClassificationScheme merepresentasikan skema klasifikasi kanonik SINERGI.
type ClassificationScheme string

const (
	SchemePDRBLU      ClassificationScheme = "PDRB_LU"
	SchemePDRBPeng    ClassificationScheme = "PDRB_PENG"
	SchemePDRBKabKota ClassificationScheme = "PDRB_KABKOTA"
)

// RuleCode adalah 20 kode aturan validasi resmi (DATA_MODEL.md §6.2).
type RuleCode string

const (
	RuleStatusNotPublished          RuleCode = "STATUS_NOT_PUBLISHED"
	RuleSourceKeyMismatch           RuleCode = "SOURCE_KEY_MISMATCH"
	RuleSheetMissing                RuleCode = "SHEET_MISSING"
	RuleHeaderSignatureMismatch     RuleCode = "HEADER_SIGNATURE_MISMATCH"
	RuleExtraUnmappedColumn         RuleCode = "EXTRA_UNMAPPED_COLUMN"
	RuleNumericRequired             RuleCode = "NUMERIC_REQUIRED"
	RuleCellError                   RuleCode = "CELL_ERROR"
	RuleFormulaNoCachedValue        RuleCode = "FORMULA_NO_CACHED_VALUE"
	RuleUnknownClassification       RuleCode = "UNKNOWN_CLASSIFICATION"
	RuleDuplicateObservationKey     RuleCode = "DUPLICATE_OBSERVATION_KEY"
	RuleNegativeNotAllowed          RuleCode = "NEGATIVE_NOT_ALLOWED"
	RuleAggregateSumMismatch        RuleCode = "AGGREGATE_SUM_MISMATCH"
	RuleSubcategorySumMismatch      RuleCode = "SUBCATEGORY_SUM_MISMATCH"
	RuleDistributionSumMismatch     RuleCode = "DISTRIBUTION_SUM_MISMATCH"
	RuleGrowthYoYCrosscheckMismatch RuleCode = "GROWTH_YOY_CROSSCHECK_MISMATCH"
	RuleGrowthQtQCrosscheckMismatch RuleCode = "GROWTH_QTQ_CROSSCHECK_MISMATCH"
	RuleGrowthCtCCrosscheckMismatch RuleCode = "GROWTH_CTC_CROSSCHECK_MISMATCH"
	RulePeriodGapDetected           RuleCode = "PERIOD_GAP_DETECTED"
	RuleRowCountDeltaAnomaly        RuleCode = "ROW_COUNT_DELTA_ANOMALY"
	RuleHistoricalOutlierSpike      RuleCode = "HISTORICAL_OUTLIER_SPIKE"
)

// Period merepresentasikan periode tahunan (Quarter = 0) atau triwulanan (Quarter = 1..4).
type Period struct {
	Year    int `json:"year"`
	Quarter int `json:"quarter"`
}

// Label mengembalikan representasi periode standar ("2025" atau "2025-TW3").
func (p Period) Label() string {
	if p.Quarter >= 1 && p.Quarter <= 4 {
		return fmt.Sprintf("%d-TW%d", p.Year, p.Quarter)
	}
	return fmt.Sprintf("%d", p.Year)
}

// PrevYear mengembalikan periode yang sama pada tahun sebelumnya (untuk YoY).
func (p Period) PrevYear() Period {
	return Period{Year: p.Year - 1, Quarter: p.Quarter}
}

// PrevQuarter mengembalikan triwulan sebelumnya (TW1 tahun y -> TW4 tahun y-1).
// Untuk periode tahunan (Quarter == 0), mengembalikan tahun sebelumnya.
func (p Period) PrevQuarter() Period {
	if p.Quarter == 0 {
		return Period{Year: p.Year - 1, Quarter: 0}
	}
	if p.Quarter == 1 {
		return Period{Year: p.Year - 1, Quarter: 4}
	}
	return Period{Year: p.Year, Quarter: p.Quarter - 1}
}

// Observation merepresentasikan satu titik data kanonik.
type Observation struct {
	RegionCode           string               `json:"region_code"`
	Period               Period               `json:"period"`
	PriceBasis           PriceBasis           `json:"price_basis"`
	ClassificationScheme ClassificationScheme `json:"classification_scheme"`
	ClassificationCode   string               `json:"classification_code"`
	Measure              string               `json:"measure"`
	Value                *float64             `json:"value"`
	FigureStatus         FigureStatus         `json:"figure_status"`
	IsDerived            bool                 `json:"is_derived"`
}

// AvailablePeriods menyaring dan mengurutkan hanya periode yang memiliki
// minimal satu observasi bernilai non-nil (mengabaikan tahun/periode kosong).
func AvailablePeriods(observations []Observation) []Period {
	seen := make(map[Period]struct{})
	for _, obs := range observations {
		if obs.Value == nil {
			continue
		}
		seen[obs.Period] = struct{}{}
	}

	periods := make([]Period, 0, len(seen))
	for p := range seen {
		periods = append(periods, p)
	}

	sort.Slice(periods, func(i, j int) bool {
		if periods[i].Year != periods[j].Year {
			return periods[i].Year < periods[j].Year
		}
		return periods[i].Quarter < periods[j].Quarter
	})

	return periods
}
