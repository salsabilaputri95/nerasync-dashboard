package sync

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"math"
	"sort"
	"strings"

	"nerasync-dashboard/services/api/internal/domain"
)

// ValidationOptions mengontrol ambang batas toleransi dan baseline historis validator.
type ValidationOptions struct {
	Classifications         []ClassificationRef
	SumTolerance            float64 // default 0.05
	DistributionTolerance   float64 // default 0.05
	GrowthTolerancePP       float64 // default 0.01
	GrowthMismatchSeverity  IssueSeverity
	BaselineRowCount        int
	RowCountDropThreshold   float64            // default 0.20 (20%)
	BaselineHistoricalValue map[string]float64 // key: "scheme|code|year|quarter|basis|measure"
	OutlierThresholdRatio   float64            // default 0.25 (25%)
}

// BaselineKey menghasilkan kunci deterministik untuk perbandingan angka historis.
func BaselineKey(o domain.Observation) string {
	return fmt.Sprintf("%s|%s|%d|%d|%s|%s",
		o.ClassificationScheme, o.ClassificationCode, o.Period.Year, o.Period.Quarter, o.PriceBasis, o.Measure)
}

// ValidateObservations menjalankan seluruh aturan validasi domain & cross-check
// (NEGATIVE_NOT_ALLOWED, AGGREGATE_SUM_MISMATCH, SUBCATEGORY_SUM_MISMATCH,
// DISTRIBUTION_SUM_MISMATCH, GROWTH_*_CROSSCHECK_MISMATCH, PERIOD_GAP_DETECTED,
// ROW_COUNT_DELTA_ANOMALY, HISTORICAL_OUTLIER_SPIKE).
func ValidateObservations(mapped []MappedObservation, opts ValidationOptions) []ValidationIssue {
	if opts.SumTolerance <= 0 {
		opts.SumTolerance = 0.05
	}
	if opts.DistributionTolerance <= 0 {
		opts.DistributionTolerance = 0.05
	}
	if opts.GrowthTolerancePP <= 0 {
		opts.GrowthTolerancePP = 0.01
	}
	if opts.GrowthMismatchSeverity == "" {
		opts.GrowthMismatchSeverity = SeverityWarning
	}
	if opts.RowCountDropThreshold <= 0 {
		opts.RowCountDropThreshold = 0.20
	}
	if opts.OutlierThresholdRatio <= 0 {
		opts.OutlierThresholdRatio = 0.25
	}

	classByKey := make(map[string]ClassificationRef, len(opts.Classifications))
	childrenByParent := make(map[string][]string)
	for _, c := range opts.Classifications {
		key := fmt.Sprintf("%s|%s", c.Scheme, c.Code)
		classByKey[key] = c
		if c.ParentCode != "" {
			pkey := fmt.Sprintf("%s|%s", c.Scheme, c.ParentCode)
			childrenByParent[pkey] = append(childrenByParent[pkey], c.Code)
		}
	}

	var issues []ValidationIssue

	type groupKey struct {
		scheme  domain.ClassificationScheme
		region  string
		period  domain.Period
		basis   domain.PriceBasis
		measure string
	}
	grouped := make(map[groupKey]map[string]MappedObservation)

	// Indeks nilai ADHK per (scheme, region, code, period) untuk cross-check YoY/QtQ/CtC.
	type seriesKey struct {
		scheme domain.ClassificationScheme
		region string
		code   string
	}
	adhkSeries := make(map[seriesKey]map[domain.Period]float64)
	quartersByYear := make(map[int]map[int]string) // year -> quarter -> sample cellRef

	for _, mo := range mapped {
		obs := mo.Observation
		if obs.Value == nil {
			continue
		}
		val := *obs.Value
		ckey := fmt.Sprintf("%s|%s", obs.ClassificationScheme, obs.ClassificationCode)
		cls := classByKey[ckey]

		// 1. NEGATIVE_NOT_ALLOWED
		if obs.Measure == "nilai" && val < 0 && !cls.AllowNegative {
			issues = append(issues, ValidationIssue{
				Severity:  SeverityError,
				RuleCode:  domain.RuleNegativeNotAllowed,
				SheetName: mo.SheetName,
				CellRef:   mo.CellRef,
				Message:   fmt.Sprintf("Nilai negatif %.4f tidak diizinkan untuk klasifikasi %s.", val, obs.ClassificationCode),
			})
		}

		// 2. HISTORICAL_OUTLIER_SPIKE
		if len(opts.BaselineHistoricalValue) > 0 && obs.FigureStatus != domain.FigureStatusRevisi {
			if baseVal, exists := opts.BaselineHistoricalValue[BaselineKey(obs)]; exists && baseVal != 0 {
				ratio := math.Abs(val-baseVal) / math.Abs(baseVal)
				if ratio > opts.OutlierThresholdRatio {
					issues = append(issues, ValidationIssue{
						Severity:  SeverityWarning,
						RuleCode:  domain.RuleHistoricalOutlierSpike,
						SheetName: mo.SheetName,
						CellRef:   mo.CellRef,
						Message:   fmt.Sprintf("Lonjakan historis %.1f%% tanpa penanda revisi 'r' (lama=%.4f, baru=%.4f).", ratio*100, baseVal, val),
					})
				}
			}
		}

		gk := groupKey{
			scheme:  obs.ClassificationScheme,
			region:  obs.RegionCode,
			period:  obs.Period,
			basis:   obs.PriceBasis,
			measure: obs.Measure,
		}
		if grouped[gk] == nil {
			grouped[gk] = make(map[string]MappedObservation)
		}
		grouped[gk][obs.ClassificationCode] = mo

		if obs.Measure == "nilai" && obs.PriceBasis == domain.PriceBasisADHK {
			sk := seriesKey{scheme: obs.ClassificationScheme, region: obs.RegionCode, code: obs.ClassificationCode}
			if adhkSeries[sk] == nil {
				adhkSeries[sk] = make(map[domain.Period]float64)
			}
			adhkSeries[sk][obs.Period] = val
		}

		if obs.Period.Quarter >= 1 && obs.Period.Quarter <= 4 {
			if quartersByYear[obs.Period.Year] == nil {
				quartersByYear[obs.Period.Year] = make(map[int]string)
			}
			if _, ok := quartersByYear[obs.Period.Year][obs.Period.Quarter]; !ok {
				quartersByYear[obs.Period.Year][obs.Period.Quarter] = mo.CellRef
			}
		}
	}

	// 3. AGGREGATE_SUM_MISMATCH, SUBCATEGORY_SUM_MISMATCH, DISTRIBUTION_SUM_MISMATCH
	for gk, byCode := range grouped {
		if gk.measure == "nilai" {
			if totalObs, hasTotal := byCode["TOTAL"]; hasTotal && totalObs.Observation.Value != nil {
				var sumLevel1 float64
				countLevel1 := 0
				for code, item := range byCode {
					if code == "TOTAL" || item.Observation.Value == nil {
						continue
					}
					cls := classByKey[fmt.Sprintf("%s|%s", gk.scheme, code)]
					if cls.Level == 1 {
						sumLevel1 += *item.Observation.Value
						countLevel1++
					}
				}
				if countLevel1 > 0 {
					diff := math.Abs(sumLevel1 - *totalObs.Observation.Value)
					if diff > opts.SumTolerance {
						issues = append(issues, ValidationIssue{
							Severity:  SeverityError,
							RuleCode:  domain.RuleAggregateSumMismatch,
							SheetName: totalObs.SheetName,
							CellRef:   totalObs.CellRef,
							Message:   fmt.Sprintf("Jumlah kategori level 1 (%.4f) selisih %.4f terhadap TOTAL (%.4f) pada %s.", sumLevel1, diff, *totalObs.Observation.Value, gk.period.Label()),
						})
					}
				}
			}

			// Cek subkategori (level >= 2) terhadap induknya (level >= 1).
			for code, parentItem := range byCode {
				if code == "TOTAL" || parentItem.Observation.Value == nil {
					continue
				}
				children := childrenByParent[fmt.Sprintf("%s|%s", gk.scheme, code)]
				if len(children) == 0 {
					continue
				}
				var sumChild float64
				foundChild := 0
				for _, chCode := range children {
					if chItem, ok := byCode[chCode]; ok && chItem.Observation.Value != nil {
						sumChild += *chItem.Observation.Value
						foundChild++
					}
				}
				if foundChild > 0 {
					diff := math.Abs(sumChild - *parentItem.Observation.Value)
					if diff > opts.SumTolerance {
						issues = append(issues, ValidationIssue{
							Severity:  SeverityError,
							RuleCode:  domain.RuleSubcategorySumMismatch,
							SheetName: parentItem.SheetName,
							CellRef:   parentItem.CellRef,
							Message:   fmt.Sprintf("Jumlah subkategori %s (%.4f) selisih %.4f terhadap induk (%.4f).", code, sumChild, diff, *parentItem.Observation.Value),
						})
					}
				}
			}
		}

		if gk.measure == "distribusi" {
			var sumDist float64
			countDist := 0
			var refSheet, refCell string
			for code, item := range byCode {
				if code == "TOTAL" || item.Observation.Value == nil {
					continue
				}
				cls := classByKey[fmt.Sprintf("%s|%s", gk.scheme, code)]
				if cls.Level == 1 {
					sumDist += *item.Observation.Value
					countDist++
					if refCell == "" {
						refSheet = item.SheetName
						refCell = item.CellRef
					}
				}
			}
			if countDist > 0 {
				diff := math.Abs(sumDist - 100.0)
				if diff > opts.DistributionTolerance {
					issues = append(issues, ValidationIssue{
						Severity:  SeverityError,
						RuleCode:  domain.RuleDistributionSumMismatch,
						SheetName: refSheet,
						CellRef:   refCell,
						Message:   fmt.Sprintf("Total distribusi level 1 = %.4f%% (selisih %.4fpp dari 100%%) pada %s.", sumDist, diff, gk.period.Label()),
					})
				}
			}
		}
	}

	// 4. GROWTH_YOY / QTQ / CTC CROSSCHECK_MISMATCH
	for _, mo := range mapped {
		obs := mo.Observation
		if obs.Value == nil {
			continue
		}
		sk := seriesKey{scheme: obs.ClassificationScheme, region: obs.RegionCode, code: obs.ClassificationCode}
		series := adhkSeries[sk]
		if len(series) == 0 {
			continue
		}

		switch obs.Measure {
		case "yoy":
			cur, okCur := series[obs.Period]
			prev, okPrev := series[obs.Period.PrevYear()]
			if okCur && okPrev {
				calc, err := domain.CalcYoY(cur, prev)
				if err == nil && math.Abs(calc-*obs.Value) > opts.GrowthTolerancePP {
					issues = append(issues, ValidationIssue{
						Severity:  opts.GrowthMismatchSeverity,
						RuleCode:  domain.RuleGrowthYoYCrosscheckMismatch,
						SheetName: mo.SheetName,
						CellRef:   mo.CellRef,
						Message:   fmt.Sprintf("Laju YoY spreadsheet (%.4f%%) berbeda dengan hitung ADHK (%.4f%%).", *obs.Value, calc),
					})
				}
			}
		case "qtq":
			cur, okCur := series[obs.Period]
			prev, okPrev := series[obs.Period.PrevQuarter()]
			if okCur && okPrev {
				calc, err := domain.CalcQtQ(cur, prev)
				if err == nil && math.Abs(calc-*obs.Value) > opts.GrowthTolerancePP {
					issues = append(issues, ValidationIssue{
						Severity:  opts.GrowthMismatchSeverity,
						RuleCode:  domain.RuleGrowthQtQCrosscheckMismatch,
						SheetName: mo.SheetName,
						CellRef:   mo.CellRef,
						Message:   fmt.Sprintf("Laju QtQ spreadsheet (%.4f%%) berbeda dengan hitung ADHK (%.4f%%).", *obs.Value, calc),
					})
				}
			}
		case "ctc":
			if obs.Period.Quarter >= 1 && obs.Period.Quarter <= 4 {
				var curSlice, prevSlice []float64
				complete := true
				for q := 1; q <= obs.Period.Quarter; q++ {
					vCur, ok1 := series[domain.Period{Year: obs.Period.Year, Quarter: q}]
					vPrev, ok2 := series[domain.Period{Year: obs.Period.Year - 1, Quarter: q}]
					if !ok1 || !ok2 {
						complete = false
						break
					}
					curSlice = append(curSlice, vCur)
					prevSlice = append(prevSlice, vPrev)
				}
				if complete {
					calc, err := domain.CalcCtC(curSlice, prevSlice)
					if err == nil && math.Abs(calc-*obs.Value) > opts.GrowthTolerancePP {
						issues = append(issues, ValidationIssue{
							Severity:  opts.GrowthMismatchSeverity,
							RuleCode:  domain.RuleGrowthCtCCrosscheckMismatch,
							SheetName: mo.SheetName,
							CellRef:   mo.CellRef,
							Message:   fmt.Sprintf("Laju CtC spreadsheet (%.4f%%) berbeda dengan hitung ADHK (%.4f%%).", *obs.Value, calc),
						})
					}
				}
			}
		}
	}

	// 5. PERIOD_GAP_DETECTED (triwulan melompat di dalam satu tahun, mis. TW1, TW2, TW4 tanpa TW3)
	for yr, qMap := range quartersByYear {
		if len(qMap) < 2 {
			continue
		}
		minQ, maxQ := 4, 1
		var sampleRef string
		for q, ref := range qMap {
			if q < minQ {
				minQ = q
			}
			if q > maxQ {
				maxQ = q
			}
			if sampleRef == "" {
				sampleRef = ref
			}
		}
		for q := minQ; q <= maxQ; q++ {
			if _, ok := qMap[q]; !ok {
				issues = append(issues, ValidationIssue{
					Severity:  SeverityWarning,
					RuleCode:  domain.RulePeriodGapDetected,
					SheetName: extractSheetFromRef(sampleRef),
					CellRef:   sampleRef,
					Message:   fmt.Sprintf("Triwulan %d-TW%d hilang di tengah seri waktu tahun %d.", yr, q, yr),
				})
			}
		}
	}

	// 6. ROW_COUNT_DELTA_ANOMALY (jumlah observasi turun > 20% dibanding versi aktif sebelumnya)
	if opts.BaselineRowCount > 0 {
		dropRatio := float64(opts.BaselineRowCount-len(mapped)) / float64(opts.BaselineRowCount)
		if dropRatio > opts.RowCountDropThreshold {
			issues = append(issues, ValidationIssue{
				Severity:  SeverityWarning,
				RuleCode:  domain.RuleRowCountDeltaAnomaly,
				SheetName: "_SINERGI",
				CellRef:   "'_SINERGI'!B6",
				Message:   fmt.Sprintf("Jumlah observasi turun %.1f%% (%d -> %d baris; batas %.0f%%).", dropRatio*100, opts.BaselineRowCount, len(mapped), opts.RowCountDropThreshold*100),
			})
		}
	}

	return issues
}

func extractSheetFromRef(cellRef string) string {
	if idx := strings.Index(cellRef, "!"); idx > 0 {
		return strings.Trim(cellRef[:idx], "'")
	}
	return ""
}

// ComputeDatasetChecksum menghasilkan hash SHA-256 deterministik untuk deteksi SKIPPED_NO_CHANGE.
func ComputeDatasetChecksum(observations []domain.Observation) string {
	lines := make([]string, 0, len(observations))
	for _, o := range observations {
		valStr := "null"
		if o.Value != nil {
			valStr = fmt.Sprintf("%.4f", *o.Value)
		}
		lines = append(lines, fmt.Sprintf("%s|%s|%d|%d|%s|%s|%s|%s|%t",
			o.RegionCode, o.ClassificationScheme, o.Period.Year, o.Period.Quarter,
			o.PriceBasis, o.ClassificationCode, o.Measure, valStr, o.IsDerived))
	}
	sort.Strings(lines)
	sum := sha256.Sum256([]byte(strings.Join(lines, "\n")))
	return hex.EncodeToString(sum[:])
}
