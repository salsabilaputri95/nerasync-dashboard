const statNumberFormatter = new Intl.NumberFormat('id-ID', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export type FigureStatusValue = 'tetap' | 'sementara' | 'sangat_sementara' | 'revisi';

/** Memformat angka neraca menggunakan lokalisasi id-ID (titik ribuan, koma desimal). */
export function formatStatNumber(value: number | null | undefined, fractionDigits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }

  if (fractionDigits === 2) {
    return statNumberFormatter.format(value);
  }

  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

/** Memformat laju pertumbuhan dengan penanda non-warna (▲/▼) dan tanda +/- eksplisit. */
export function formatGrowthPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }

  const formatted = statNumberFormatter.format(Math.abs(value));
  if (value > 0) {
    return `▲ +${formatted}%`;
  }
  if (value < 0) {
    return `▼ -${formatted}%`;
  }
  return `— ${formatted}%`;
}

/**
 * Menyingkat label sumbu grafik untuk angka besar (satuan Miliar Rupiah -> T / M)
 * sesuai DESIGN_SYSTEM.md §3.3 (mis. 812.300 Miliar -> "Rp 812,3 T").
 */
export function formatCompactIdr(valueInBillions: number | null | undefined): string {
  if (
    valueInBillions === null ||
    valueInBillions === undefined ||
    !Number.isFinite(valueInBillions)
  ) {
    return '—';
  }

  const abs = Math.abs(valueInBillions);
  const sign = valueInBillions < 0 ? '-' : '';

  if (abs >= 1_000) {
    return `${sign}Rp ${formatStatNumber(abs / 1_000, 1)} T`;
  }
  if (abs >= 1) {
    return `${sign}Rp ${formatStatNumber(abs, 1)} M`;
  }
  return `${sign}Rp ${formatStatNumber(abs * 1_000, 0)} Jt`;
}

/** Mengembalikan simbol standar BPS (*, **, r) untuk status angka non-tetap. */
export function formatFigureStatusMarker(status: FigureStatusValue | string | undefined): string {
  switch (status) {
    case 'sementara':
      return '*';
    case 'sangat_sementara':
      return '**';
    case 'revisi':
      return 'r';
    default:
      return '';
  }
}

/** Mengembalikan label teks penuh untuk screen reader & tooltip status angka BPS. */
export function formatFigureStatusLabel(status: FigureStatusValue | string | undefined): string {
  switch (status) {
    case 'sementara':
      return 'Angka Sementara (*)';
    case 'sangat_sementara':
      return 'Angka Sangat Sementara (**)';
    case 'revisi':
      return 'Angka Revisi (r)';
    default:
      return 'Angka Tetap';
  }
}

/** Memformat periode tahunan (quarter = 0) atau triwulanan (1..4). */
export function formatPeriodLabel(year: number, quarter: number): string {
  if (quarter >= 1 && quarter <= 4) {
    return `${year}-TW${quarter}`;
  }
  return String(year);
}
