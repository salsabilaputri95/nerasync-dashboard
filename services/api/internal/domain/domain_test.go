package domain

import (
	"errors"
	"testing"
	"time"
)

func floatPtr(v float64) *float64 {
	return &v
}

func TestIndicatorCalculations(t *testing.T) {
	t.Parallel()

	t.Run("CalcYoY handles growth, contraction, rounding, and zero denominator", func(t *testing.T) {
		t.Parallel()

		got, err := CalcYoY(105.12345, 100.0)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if got != 5.1235 {
			t.Fatalf("CalcYoY = %v, want 5.1235", got)
		}

		contraction, err := CalcYoY(98.8, 100.0)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if contraction != -1.2 {
			t.Fatalf("CalcYoY contraction = %v, want -1.2", contraction)
		}

		if _, err := CalcYoY(100.0, 0); !errors.Is(err, ErrDivisionByZero) {
			t.Fatalf("expected ErrDivisionByZero, got %v", err)
		}
	})

	t.Run("CalcQtQ and Period.PrevQuarter handle TW1 to previous year TW4 transition", func(t *testing.T) {
		t.Parallel()

		p := Period{Year: 2026, Quarter: 1}
		prev := p.PrevQuarter()
		if prev != (Period{Year: 2025, Quarter: 4}) {
			t.Fatalf("PrevQuarter = %+v, want {2025 4}", prev)
		}

		got, err := CalcQtQ(110.0, 100.0)
		if err != nil || got != 10.0 {
			t.Fatalf("CalcQtQ = (%v, %v), want (10, nil)", got, err)
		}

		if _, err := CalcQtQ(110.0, 0); !errors.Is(err, ErrDivisionByZero) {
			t.Fatalf("expected ErrDivisionByZero, got %v", err)
		}
	})

	t.Run("CalcCtC computes cumulative growth and rejects invalid input", func(t *testing.T) {
		t.Parallel()

		got, err := CalcCtC([]float64{110, 121}, []float64{100, 100})
		if err != nil || got != 15.5 {
			t.Fatalf("CalcCtC = (%v, %v), want (15.5, nil)", got, err)
		}

		if _, err := CalcCtC([]float64{100}, []float64{100, 100}); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("expected ErrInvalidInput, got %v", err)
		}
		if _, err := CalcCtC([]float64{100}, []float64{0}); !errors.Is(err, ErrDivisionByZero) {
			t.Fatalf("expected ErrDivisionByZero, got %v", err)
		}
	})

	t.Run("Distribution, GrowthSourceYoY, ImplicitIndex, and ImplicitGrowth", func(t *testing.T) {
		t.Parallel()

		dist, err := CalcDistribution(250.0, 1000.0)
		if err != nil || dist != 25.0 {
			t.Fatalf("CalcDistribution = (%v, %v), want (25, nil)", dist, err)
		}

		src, err := CalcGrowthSourceYoY(220.0, 200.0, 1000.0)
		if err != nil || src != 2.0 {
			t.Fatalf("CalcGrowthSourceYoY = (%v, %v), want (2, nil)", src, err)
		}

		idx, err := CalcImplicitIndex(150.0, 100.0)
		if err != nil || idx != 150.0 {
			t.Fatalf("CalcImplicitIndex = (%v, %v), want (150, nil)", idx, err)
		}

		impGrowth, err := CalcImplicitGrowth(156.0, 150.0)
		if err != nil || impGrowth != 4.0 {
			t.Fatalf("CalcImplicitGrowth = (%v, %v), want (4, nil)", impGrowth, err)
		}
	})
}

func TestAvailablePeriodsSkipsEmptyYears(t *testing.T) {
	t.Parallel()

	obs := []Observation{
		{Period: Period{Year: 2020, Quarter: 0}, Value: nil},
		{Period: Period{Year: 2025, Quarter: 0}, Value: floatPtr(8340.51)},
		{Period: Period{Year: 2019, Quarter: 0}, Value: floatPtr(6442.68)},
		{Period: Period{Year: 2026, Quarter: 0}, Value: nil},
		{Period: Period{Year: 2021, Quarter: 0}, Value: floatPtr(6392.74)},
	}

	got := AvailablePeriods(obs)
	if len(got) != 3 {
		t.Fatalf("len(AvailablePeriods) = %d, want 3 (2020 & 2026 must be skipped)", len(got))
	}
	if got[0].Year != 2019 || got[1].Year != 2021 || got[2].Year != 2025 {
		t.Fatalf("AvailablePeriods = %+v, want [2019, 2021, 2025]", got)
	}
}

func TestSanitizeExportCell(t *testing.T) {
	t.Parallel()

	cases := []struct {
		in   string
		want string
	}{
		{in: "=CMD('calc')", want: "'=CMD('calc')"},
		{in: "+SUM(1,2)", want: "'+SUM(1,2)"},
		{in: "-abc", want: "'-abc"},
		{in: "@HYPERLINK", want: "'@HYPERLINK"},
		{in: "\tTAB", want: "'\tTAB"},
		{in: "\rCR", want: "'\rCR"},
		{in: "-1.20", want: "-1.20"},
		{in: "+4.50", want: "+4.50"},
		{in: "Pertanian", want: "Pertanian"},
		{in: "", want: ""},
	}

	for _, tc := range cases {
		if got := SanitizeExportCell(tc.in); got != tc.want {
			t.Errorf("SanitizeExportCell(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestEmbargoWIBConversionAndBoundary(t *testing.T) {
	t.Parallel()

	// Batas pergantian tahun WIB -> UTC: 2026-01-01 00:30 WIB == 2025-12-31T17:30:00Z
	publishUTC, err := ParseEmbargoWIB("2026-01-01 00:30 WIB")
	if err != nil {
		t.Fatalf("ParseEmbargoWIB error: %v", err)
	}
	wantUTC := time.Date(2025, 12, 31, 17, 30, 0, 0, time.UTC)
	if !publishUTC.Equal(wantUTC) {
		t.Fatalf("publishUTC = %s, want %s", publishUTC.Format(time.RFC3339), wantUTC.Format(time.RFC3339))
	}

	if gotWIB := FormatWIB(publishUTC); gotWIB != "2026-01-01 00:30 WIB" {
		t.Fatalf("FormatWIB = %q, want 2026-01-01 00:30 WIB", gotWIB)
	}

	// 1 detik sebelum publish_at -> belum rilis (fail-closed)
	if IsEmbargoReleased(publishUTC, publishUTC.Add(-1*time.Second)) {
		t.Fatal("expected embargo to remain closed 1 second before publish_at")
	}
	// Tepat pada publish_at -> sudah rilis
	if !IsEmbargoReleased(publishUTC, publishUTC) {
		t.Fatal("expected embargo to open at exact publish_at")
	}
}
