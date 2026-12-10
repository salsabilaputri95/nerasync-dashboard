import { formatCompactIdr, formatGrowthPercent, formatStatNumber } from '@/lib/format/number';

export const DOMAIN_CATEGORY_SLUGS = [
  'ekonomi-pdrb',
  'kemiskinan-naker',
  'pendidikan-kesehatan',
  'kependudukan-gender',
  'pertanian-pangan',
  'infrastruktur-polkam',
] as const;

export type DomainCategorySlug = (typeof DOMAIN_CATEGORY_SLUGS)[number];

export type IndicatorVisualType =
  'nominal' | 'real' | 'percent' | 'growth' | 'index' | 'ratio' | 'count' | 'multi_pdrb';

export interface DomainCategoryMeta {
  slug: DomainCategorySlug;
  label: string;
  shortLabel: string;
  description: string;
  wave: 1 | 2;
  sourceTabs: readonly string[];
}

export const DOMAIN_CATEGORIES: readonly DomainCategoryMeta[] = [
  {
    slug: 'ekonomi-pdrb',
    label: 'Ekonomi & PDRB',
    shortLabel: 'Ekonomi',
    description:
      'Enam indikator utama PDRB (ADHB, ADHK, Distribusi, YoY, Indeks Implisit, Laju Implisit), Indeks Kemahalan Konstruksi (IKK), dan Alokasi DAU.',
    wave: 1,
    sourceTabs: ['PDRB', 'Indeks Kemahalan Konstruksi'],
  },
  {
    slug: 'kemiskinan-naker',
    label: 'Kemiskinan & Ketenagakerjaan',
    shortLabel: 'Kemiskinan & Naker',
    description:
      'Persentase & jumlah penduduk miskin, Garis Kemiskinan, Indeks P1/P2, Tingkat Pengangguran Terbuka (TPT), dan TPAK 24 Kab/Kota.',
    wave: 1,
    sourceTabs: ['Kemiskinan', 'Tenaga Kerja'],
  },
  {
    slug: 'pendidikan-kesehatan',
    label: 'Pendidikan & Kesehatan',
    shortLabel: 'Pendidikan & Kes.',
    description:
      'Angka Partisipasi Sekolah (APS), APK, APM jenjang SD–PT, Umur Harapan Hidup (UHH), Angka Kesakitan, dan indikator kesehatan ibu.',
    wave: 1,
    sourceTabs: ['Pendidikan', 'KESEHATAN'],
  },
  {
    slug: 'kependudukan-gender',
    label: 'Kependudukan & Gender',
    shortLabel: 'Penduduk & IPG',
    description:
      'Jumlah dan kepadatan penduduk, Rasio Jenis Kelamin, Rasio Ketergantungan, serta Indeks Pembangunan Gender (IPG).',
    wave: 1,
    sourceTabs: ['Kependudukan', 'IPG'],
  },
  {
    slug: 'pertanian-pangan',
    label: 'Pertanian & Pangan',
    shortLabel: 'Pertanian',
    description:
      'Luas panen & produksi padi (ton GKG), produksi beras, fase tanaman KSA, serta komoditas hortikultura Sulawesi Selatan (Gelombang 2).',
    wave: 2,
    sourceTabs: ['LUAS PANEN DAN PRODUKSI PADI', 'HOLTIKULTURA'],
  },
  {
    slug: 'infrastruktur-polkam',
    label: 'Infrastruktur, Politik & Keamanan',
    shortLabel: 'Infra & Polkam',
    description:
      'Kapasitas & pelanggan perusahaan air bersih, DPRD, Perda, Ormas, fasilitas kepolisian, dan indikator kriminalitas (Gelombang 2).',
    wave: 2,
    sourceTabs: ['Air', 'Politik Keamanan'],
  },
] as const;

export function getDomainCategory(slug: string): DomainCategoryMeta | undefined {
  return DOMAIN_CATEGORIES.find((c) => c.slug === slug);
}

export function getIndicatorTypeMeta(type?: IndicatorVisualType): {
  badgeLabel: string;
  badgeVariant: 'info' | 'success' | 'warning' | 'neutral';
  chartKind: 'bar' | 'line' | 'growth' | 'index';
} {
  switch (type) {
    case 'multi_pdrb':
      return { badgeLabel: '6 Indikator PDRB', badgeVariant: 'info', chartKind: 'bar' };
    case 'nominal':
      return { badgeLabel: 'Nilai Nominal', badgeVariant: 'info', chartKind: 'bar' };
    case 'real':
      return { badgeLabel: 'Nilai Riil', badgeVariant: 'success', chartKind: 'bar' };
    case 'percent':
      return { badgeLabel: 'Persentase (%)', badgeVariant: 'success', chartKind: 'line' };
    case 'growth':
      return { badgeLabel: 'Laju (%)', badgeVariant: 'warning', chartKind: 'growth' };
    case 'index':
      return { badgeLabel: 'Indeks / Tahun', badgeVariant: 'info', chartKind: 'index' };
    case 'ratio':
      return { badgeLabel: 'Rasio / Kepadatan', badgeVariant: 'neutral', chartKind: 'line' };
    case 'count':
    default:
      return { badgeLabel: 'Jumlah Absolut', badgeVariant: 'neutral', chartKind: 'bar' };
  }
}

export function formatIndicatorHeadline(
  value: number | null | undefined,
  type?: IndicatorVisualType,
  unit?: string,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const uLower = (unit ?? '').toLowerCase();
  if (type === 'multi_pdrb' || uLower.includes('miliar rupiah')) {
    return formatCompactIdr(value);
  }
  if (type === 'growth') {
    return formatGrowthPercent(value);
  }
  if (type === 'percent' || uLower.includes('persen') || uLower === '%') {
    return `${formatStatNumber(value, 2)}%`;
  }
  if (uLower.includes('rp/kapita')) {
    return `Rp ${formatStatNumber(value, 0)}`;
  }
  if (type === 'count' && Math.abs(value) >= 1000) {
    return formatStatNumber(value, 0);
  }
  return formatStatNumber(value, 2);
}
