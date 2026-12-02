package domain

import (
	"errors"
	"math"
)

var (
	// ErrDivisionByZero dikembalikan saat nilai pembanding/pembagi bernilai nol.
	ErrDivisionByZero = errors.New("division by zero in indicator calculation")
	// ErrInvalidInput dikembalikan saat input deret tidak valid atau tidak cocok panjangnya.
	ErrInvalidInput = errors.New("invalid input for indicator calculation")
)

// Round4 membulatkan angka ke 4 angka di belakang koma agar selaras dengan NUMERIC(20,4).
func Round4(v float64) float64 {
	const factor = 10000.0
	rounded := math.Round(v*factor) / factor
	if rounded == 0 {
		return 0
	}
	return rounded
}

// CalcYoY menghitung laju pertumbuhan Year-on-Year: ((current / prevYear) - 1) * 100.
func CalcYoY(current, prevYear float64) (float64, error) {
	if prevYear == 0 || math.IsNaN(current) || math.IsNaN(prevYear) || math.IsInf(current, 0) || math.IsInf(prevYear, 0) {
		return 0, ErrDivisionByZero
	}
	return Round4(((current / prevYear) - 1.0) * 100.0), nil
}

// CalcQtQ menghitung laju pertumbuhan Quarter-to-Quarter: ((current / prevQuarter) - 1) * 100.
func CalcQtQ(current, prevQuarter float64) (float64, error) {
	if prevQuarter == 0 || math.IsNaN(current) || math.IsNaN(prevQuarter) || math.IsInf(current, 0) || math.IsInf(prevQuarter, 0) {
		return 0, ErrDivisionByZero
	}
	return Round4(((current / prevQuarter) - 1.0) * 100.0), nil
}

// CalcCtC menghitung laju pertumbuhan kumulatif Cumulative-to-Cumulative:
// (sum(cumCurrent) / sum(cumPrevYear) - 1) * 100.
func CalcCtC(cumCurrent, cumPrevYear []float64) (float64, error) {
	if len(cumCurrent) == 0 || len(cumCurrent) != len(cumPrevYear) {
		return 0, ErrInvalidInput
	}

	var sumCur, sumPrev float64
	for i := range cumCurrent {
		if math.IsNaN(cumCurrent[i]) || math.IsNaN(cumPrevYear[i]) {
			return 0, ErrInvalidInput
		}
		sumCur += cumCurrent[i]
		sumPrev += cumPrevYear[i]
	}

	if sumPrev == 0 {
		return 0, ErrDivisionByZero
	}

	return Round4(((sumCur / sumPrev) - 1.0) * 100.0), nil
}

// CalcDistribution menghitung persentase distribusi sektor terhadap total PDRB.
func CalcDistribution(sectorVal, totalVal float64) (float64, error) {
	if totalVal == 0 || math.IsNaN(sectorVal) || math.IsNaN(totalVal) {
		return 0, ErrDivisionByZero
	}
	return Round4((sectorVal / totalVal) * 100.0), nil
}

// CalcGrowthSourceYoY menghitung sumber pertumbuhan YoY (dalam poin persen):
// ((sectorCur - sectorPrev) / totalPrev) * 100.
func CalcGrowthSourceYoY(sectorCur, sectorPrev, totalPrev float64) (float64, error) {
	if totalPrev == 0 || math.IsNaN(sectorCur) || math.IsNaN(sectorPrev) || math.IsNaN(totalPrev) {
		return 0, ErrDivisionByZero
	}
	return Round4(((sectorCur - sectorPrev) / totalPrev) * 100.0), nil
}

// CalcImplicitIndex menghitung Indeks Implisit PDRB: (ADHB / ADHK) * 100.
func CalcImplicitIndex(adhb, adhk float64) (float64, error) {
	if adhk == 0 || math.IsNaN(adhb) || math.IsNaN(adhk) {
		return 0, ErrDivisionByZero
	}
	return Round4((adhb / adhk) * 100.0), nil
}

// CalcImplicitGrowth menghitung laju implisit PDRB: ((indexCur / indexPrev) - 1) * 100.
func CalcImplicitGrowth(indexCur, indexPrev float64) (float64, error) {
	if indexPrev == 0 || math.IsNaN(indexCur) || math.IsNaN(indexPrev) {
		return 0, ErrDivisionByZero
	}
	return Round4(((indexCur / indexPrev) - 1.0) * 100.0), nil
}
