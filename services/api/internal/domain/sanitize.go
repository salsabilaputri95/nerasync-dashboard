package domain

import (
	"errors"
	"strconv"
	"strings"
	"time"
)

// wibZone adalah zona waktu tetap Asia/Jakarta (UTC+7) agar tidak bergantung pada tzdata OS/distroless.
var wibZone = time.FixedZone("WIB", 7*60*60)

// ErrInvalidEmbargoTime dikembalikan saat format jadwal rilis WIB/ISO 8601 tidak dikenali.
var ErrInvalidEmbargoTime = errors.New("invalid embargo timestamp format")

// SanitizeExportCell menetralkan sel teks ekspor CSV/XLSX dari risiko formula injection
// (=, +, -, @, \t, \r) tanpa mengubah representasi angka negatif murni seperti "-1.20".
func SanitizeExportCell(raw string) string {
	if raw == "" {
		return raw
	}

	first := raw[0]
	if first != '=' && first != '+' && first != '-' && first != '@' && first != '\t' && first != '\r' {
		return raw
	}

	// Pertahankan nilai numerik murni (mis. -1.20 atau +3.50) agar tetap bertipe angka di ekspor.
	if (first == '-' || first == '+') && isPureNumber(raw) {
		return raw
	}

	return "'" + raw
}

func isPureNumber(s string) bool {
	trimmed := strings.TrimSpace(s)
	if trimmed == "" || trimmed != s {
		return false
	}
	_, err := strconv.ParseFloat(trimmed, 64)
	return err == nil
}

// ParseEmbargoWIB mengonversi string jadwal rilis dari tab _SINERGI (WIB atau RFC3339) ke UTC.
func ParseEmbargoWIB(raw string) (time.Time, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return time.Time{}, ErrInvalidEmbargoTime
	}

	if parsed, err := time.Parse(time.RFC3339, trimmed); err == nil {
		return parsed.UTC(), nil
	}

	cleanWIB := strings.TrimSpace(strings.TrimSuffix(strings.TrimSuffix(trimmed, "WIB"), "wib"))
	layouts := []string{
		"2006-01-02 15:04:05",
		"2006-01-02 15:04",
	}
	for _, layout := range layouts {
		if parsed, err := time.ParseInLocation(layout, cleanWIB, wibZone); err == nil {
			return parsed.UTC(), nil
		}
	}

	return time.Time{}, ErrInvalidEmbargoTime
}

// FormatWIB memformat waktu UTC menjadi string standar tampilan WIB ("2006-01-02 15:04 WIB").
func FormatWIB(utc time.Time) string {
	return utc.In(wibZone).Format("2006-01-02 15:04 WIB")
}

// IsEmbargoReleased mengembalikan true hanya jika nowUTC >= publishAtUTC (fail-closed sebelum jadwal).
func IsEmbargoReleased(publishAtUTC, nowUTC time.Time) bool {
	return !nowUTC.UTC().Before(publishAtUTC.UTC())
}
