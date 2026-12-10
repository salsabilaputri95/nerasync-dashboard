'use client';

import { ArrowRight, BarChart3, ChevronRight, PieChart, Search } from 'lucide-react';
import Link from 'next/link';
import { Suspense, useMemo, useState } from 'react';

import { buildMultiDomainIndicatorOption } from '@/components/charts/chart-options';
import { ChartWrapper } from '@/components/charts/ChartWrapper';
import { useChartRuntimePrefs } from '@/components/charts/useChartRuntimePrefs';
import { useTheme } from '@/components/theme/ThemeProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyStatePanel, ErrorStatePanel, SkeletonCard } from '@/components/ui/state-panels';
import { DatasetAnalyticsView } from '@/features/datasets/components/DatasetAnalyticsView';
import { usePublicDatasetsQuery } from '@/features/datasets/hooks/useDatasetQuery';
import type { DatasetSummary } from '@/lib/api/client';
import {
  DOMAIN_CATEGORIES,
  formatIndicatorHeadline,
  getDomainCategory,
  getIndicatorTypeMeta,
  type DomainCategorySlug,
  type IndicatorVisualType,
} from '@/lib/content/domains';
import { formatGrowthPercent, formatStatNumber } from '@/lib/format/number';
import type { IndicatorSeriesPoint } from '@/lib/query/selectors';
import { GlobalIndicatorSearch } from './GlobalIndicatorSearch';
import { IndicatorSparklineCard } from './IndicatorSparklineCard';
import { MacroSummaryStrip } from './MacroSummaryStrip';

export interface DomainCategoryViewProps {
  category: DomainCategorySlug;
}

const TYPE_FILTERS: { value: 'all' | IndicatorVisualType; label: string }[] = [
  { value: 'all', label: 'Semua Tipe' },
  { value: 'percent', label: 'Persentase (%)' },
  { value: 'index', label: 'Indeks / Tahun' },
  { value: 'nominal', label: 'Nilai Nominal' },
  { value: 'count', label: 'Jumlah Absolut' },
  { value: 'ratio', label: 'Rasio' },
];

/** Mengonversi sparkline_summary.series ke IndicatorSeriesPoint[] tanpa ekstra panggilan API. */
function sparklineToIndicatorSeries(ds: DatasetSummary): IndicatorSeriesPoint[] {
  const raw = ds.sparkline_summary?.series ?? [];
  const isPercent = ds.indicator_type === 'percent';
  const result: IndicatorSeriesPoint[] = [];

  for (let i = 0; i < raw.length; i++) {
    const pt = raw[i];
    if (!pt) continue;
    const prev = i > 0 ? raw[i - 1] : undefined;
    let deltaFromPrev: number | null = null;
    if (prev && Number.isFinite(prev.value)) {
      if (isPercent) {
        deltaFromPrev = pt.value - prev.value;
      } else if (prev.value !== 0) {
        deltaFromPrev = ((pt.value - prev.value) / Math.abs(prev.value)) * 100;
      }
    }
    result.push({
      period: { year: pt.year, quarter: 0, label: String(pt.year) },
      value: pt.value,
      figureStatus: 'tetap',
      deltaFromPrev,
    });
  }
  return result;
}

function FeaturedDomainChartCard({ dataset }: { dataset: DatasetSummary }) {
  const { theme } = useTheme();
  const { reducedMotion, isMobile } = useChartRuntimePrefs();
  const typeMeta = getIndicatorTypeMeta(dataset.indicator_type);
  const points = useMemo(() => sparklineToIndicatorSeries(dataset), [dataset]);
  const spark = dataset.sparkline_summary;

  const headline = formatIndicatorHeadline(
    spark?.latest_value,
    dataset.indicator_type,
    dataset.unit,
  );

  let deltaBadge: string | null = null;
  let positive = true;
  if (dataset.indicator_type === 'percent' && typeof spark?.delta === 'number') {
    positive = spark.delta >= 0;
    deltaBadge = `${positive ? '▲ +' : '▼ '}${formatStatNumber(spark.delta, 2)} poin`;
  } else if (typeof spark?.delta_percent === 'number' && Number.isFinite(spark.delta_percent)) {
    positive = spark.delta_percent >= 0;
    deltaBadge = `${positive ? '▲ ' : '▼ '}${formatGrowthPercent(spark.delta_percent)}`;
  }

  const option = useMemo(() => {
    if (points.length === 0) return null;
    return buildMultiDomainIndicatorOption(points, {
      theme,
      reducedMotion,
      isMobile,
      includeWatermark: false,
      seriesName: 'Sulawesi Selatan',
      unit: dataset.unit,
      indicatorType: dataset.indicator_type ?? 'count',
    });
  }, [points, theme, reducedMotion, isMobile, dataset.unit, dataset.indicator_type]);

  const periodRange =
    points.length > 0
      ? `${points[0]?.period.label}–${points[points.length - 1]?.period.label}`
      : (dataset.release_period ?? '');

  return (
    <Card className="flex flex-col justify-between p-4">
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant={typeMeta.badgeVariant}>{typeMeta.badgeLabel}</Badge>
            {periodRange && <Badge variant="neutral">{periodRange}</Badge>}
          </div>
          {deltaBadge && (
            <span
              className={`text-xs font-semibold tabular-nums ${
                positive ? 'text-[var(--ui-status-success)]' : 'text-[var(--ui-status-error)]'
              }`}
            >
              {deltaBadge}
            </span>
          )}
        </div>

        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h3 className="text-sm font-bold leading-snug text-text-primary">{dataset.title}</h3>
          <div className="shrink-0 text-right">
            <p className="text-lg font-bold tabular-nums text-primary">{headline}</p>
            <p className="text-[11px] text-text-muted">
              {dataset.unit} {spark?.latest_year ? `(${spark.latest_year})` : ''}
            </p>
          </div>
        </div>

        {option && (
          <ChartWrapper
            title={`Tren ${dataset.title}`}
            description={`Seluruh periode tersedia (${points.length} periode, Provinsi Sulawesi Selatan).`}
            option={option}
            exportFilename={dataset.slug}
            sourceLabel={`BPS Sulawesi Selatan · ${dataset.title}`}
            heightClassName="h-[250px]"
          />
        )}

        {dataset.plain_summary && (
          <p className="mt-2.5 text-xs leading-relaxed text-text-secondary">
            {dataset.plain_summary}
          </p>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
        <span className="text-[11px] tabular-nums text-text-muted">
          Tab: {dataset.source_tab ?? '-'} · {spark?.entity_count ?? 25} wilayah
        </span>
        <Link
          href={`/data/${dataset.slug}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          Bandingkan 24 Kab/Kota &amp; Tabel
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </Card>
  );
}

/**
 * Tampilan 2 Tingkat per Bidang Tematik (/bidang/[category]):
 * - Untuk ekonomi-pdrb: menampilkan 6 Indikator Utama PDRB secara penuh + IKK & DAU.
 * - Untuk bidang lain: Tingkat 1 (4-6 grafik ECharts interaktif penuh langsung tampil) +
 *   Tingkat 2 (katalog lengkap dengan pencarian lokal & filter tipe indikator).
 */
export function DomainCategoryView({ category }: DomainCategoryViewProps) {
  const meta = getDomainCategory(category);
  const { data: allDatasets = [], isLoading, isError, refetch } = usePublicDatasetsQuery();
  const [localQuery, setLocalQuery] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | IndicatorVisualType>('all');

  const categoryDatasets = useMemo(
    () => allDatasets.filter((ds) => ds.category === category),
    [allDatasets, category],
  );

  // Untuk ekonomi-pdrb, dataset PDRB utama ditampilkan via DatasetAnalyticsView (6 indikator penuh)
  const nonPdrbDatasets = useMemo(
    () =>
      category === 'ekonomi-pdrb'
        ? categoryDatasets.filter((ds) => ds.slug !== 'pdrb-kabkota-sulsel')
        : categoryDatasets,
    [category, categoryDatasets],
  );

  const featuredDatasets = useMemo(() => {
    const feat = nonPdrbDatasets.filter(
      (ds) => ds.is_featured && (ds.sparkline_summary?.series?.length ?? 0) >= 2,
    );
    if (feat.length > 0) {
      return feat.slice(0, 6);
    }
    return nonPdrbDatasets
      .filter((ds) => (ds.sparkline_summary?.series?.length ?? 0) >= 2)
      .slice(0, 4);
  }, [nonPdrbDatasets]);

  const filteredCatalog = useMemo(() => {
    const q = localQuery.trim().toLowerCase();
    return nonPdrbDatasets.filter((ds) => {
      if (selectedType !== 'all' && ds.indicator_type !== selectedType) {
        return false;
      }
      if (!q) return true;
      return (
        ds.title.toLowerCase().includes(q) ||
        (ds.source_tab ?? '').toLowerCase().includes(q) ||
        (ds.plain_summary ?? '').toLowerCase().includes(q)
      );
    });
  }, [nonPdrbDatasets, localQuery, selectedType]);

  if (!meta) {
    return null;
  }

  return (
    <main id="main-content" className="mx-auto max-w-[1280px] space-y-8 px-4 py-7 md:px-6 lg:px-8">
      {/* Breadcrumb & Header Bidang */}
      <div className="space-y-4 border-b border-border pb-6">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-1 text-xs text-text-muted"
        >
          <Link href="/" className="hover:text-primary hover:underline">
            Beranda
          </Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="font-semibold text-text-primary">{meta.label}</span>
        </nav>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge variant={categoryDatasets.length > 0 ? 'info' : 'neutral'}>
                {categoryDatasets.length > 0
                  ? 'Bidang Aktif · Data Resmi BPS'
                  : 'Terjadwal · Gelombang Berikutnya'}
              </Badge>
              {!isLoading && (
                <Badge variant="success">{categoryDatasets.length} Indikator Tersedia</Badge>
              )}
              <Badge variant="neutral">Tab: {meta.sourceTabs.join(' · ')}</Badge>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-text-primary md:text-3xl">
              {meta.label}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-text-secondary md:text-base">
              {meta.description}
            </p>
          </div>

          <div className="w-full sm:w-72">
            <GlobalIndicatorSearch compact placeholder="Cari indikator lintas bidang..." />
          </div>
        </div>

        {/* Sub-navigasi cepat antar 6 bidang */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {DOMAIN_CATEGORIES.map((c) => {
            const active = c.slug === category;
            return (
              <Link
                key={c.slug}
                href={`/bidang/${c.slug}`}
                aria-current={active ? 'page' : undefined}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border bg-surface text-text-secondary hover:border-primary hover:text-primary'
                }`}
              >
                {c.shortLabel}
              </Link>
            );
          })}
        </div>
      </div>

      {isError && (
        <ErrorStatePanel
          title="Gagal memuat indikator bidang"
          description="Terjadi kendala saat mengambil data publik. Silakan coba muat ulang."
          onRetry={() => void refetch()}
        />
      )}

      {/* Kasus Khusus Bidang Ekonomi & PDRB: 6 Indikator PDRB Penuh + Sub-link Lapangan Usaha & Pengeluaran */}
      {category === 'ekonomi-pdrb' && (
        <section aria-labelledby="pdrb-6-indikator-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-alt p-3.5">
            <div className="text-xs text-text-secondary">
              <strong className="text-text-primary">Pendekatan PDRB Lainnya:</strong> Telusuri
              rincian 17 kategori Lapangan Usaha dan komponen Pengeluaran.
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/pdrb-lapangan-usaha">
                  <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                  PDRB Lapangan Usaha
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/pdrb-pengeluaran">
                  <PieChart className="h-3.5 w-3.5" aria-hidden="true" />
                  PDRB Pengeluaran
                </Link>
              </Button>
            </div>
          </div>

          <Suspense fallback={<SkeletonCard className="h-[460px]" />}>
            <DatasetAnalyticsView
              slug="pdrb-kabkota-sulsel"
              pageTitle="6 Indikator Utama PDRB Sulawesi Selatan"
              pageSubtitle="ADHB, ADHK, Distribusi, Pertumbuhan YoY, Indeks Implisit, dan Laju Implisit — tampil langsung lintas seluruh periode tersedia."
            />
          </Suspense>
        </section>
      )}

      {/* Gelombang 2 Belum Terisi */}
      {!isLoading && categoryDatasets.length === 0 && (
        <EmptyStatePanel
          title={`Bidang ${meta.label} siap dibuka pada Gelombang 2`}
          description={`Tab sumber spreadsheet (${meta.sourceTabs.join(', ')}) telah terpetakan dalam arsitektur SINERGI dan akan dipublikasikan secara otomatis pada rilis Gelombang 2 tanpa menampilkan data simulasi.`}
        />
      )}

      {/* Ringkasan Eksekutif Bidang (untuk non-ekonomi) */}
      {category !== 'ekonomi-pdrb' && !isLoading && featuredDatasets.length > 0 && (
        <MacroSummaryStrip
          items={featuredDatasets.slice(0, 4)}
          title={`Sorotan Utama ${meta.label}`}
        />
      )}

      {/* Tingkat 1: Grafik Interaktif Penuh untuk Indikator Utama */}
      {!isLoading && featuredDatasets.length > 0 && (
        <section aria-labelledby="tingkat-1-grafik-heading" className="space-y-4">
          <div>
            <h2
              id="tingkat-1-grafik-heading"
              className="text-xl font-bold tracking-tight text-text-primary"
            >
              {category === 'ekonomi-pdrb'
                ? 'Indikator Ekonomi & Fiskal Pendukung (IKK & DAU)'
                : `Grafik Interaktif Indikator Utama (${featuredDatasets.length} Sorotan)`}
            </h2>
            <p className="text-sm text-text-secondary">
              Menampilkan seluruh periode yang tersedia secara langsung (Skip Empty Periods). Klik{' '}
              <em>Bandingkan 24 Kab/Kota &amp; Tabel</em> untuk analisis wilayah lebih mendalam.
            </p>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {featuredDatasets.map((ds) => (
              <FeaturedDomainChartCard key={ds.slug} dataset={ds} />
            ))}
          </div>
        </section>
      )}

      {/* Tingkat 2: Katalog Lengkap Bidang dengan Pencarian & Filter Tipe */}
      {!isLoading && nonPdrbDatasets.length > 0 && (
        <section aria-labelledby="tingkat-2-katalog-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                id="tingkat-2-katalog-heading"
                className="text-xl font-bold tracking-tight text-text-primary"
              >
                Katalog Lengkap {meta.label} ({filteredCatalog.length} Indikator)
              </h2>
              <p className="text-sm text-text-secondary">
                Saring indikator menurut kata kunci atau jenis satuan agar perbandingan tidak
                keliru.
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={localQuery}
                onChange={(e) => setLocalQuery(e.target.value)}
                placeholder={`Saring indikator ${meta.shortLabel}...`}
                aria-label={`Saring indikator dalam bidang ${meta.label}`}
                className="h-10 w-full rounded-md border border-border-strong bg-surface pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-[var(--ui-focus-ring)]"
              />
            </div>
          </div>

          {/* Pil Filter Tipe Indikator */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter tipe indikator">
            {TYPE_FILTERS.map((tf) => {
              const active = selectedType === tf.value;
              return (
                <button
                  key={tf.value}
                  type="button"
                  onClick={() => setSelectedType(tf.value)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-surface text-text-secondary hover:border-primary hover:text-primary'
                  }`}
                >
                  {tf.label}
                </button>
              );
            })}
          </div>

          {filteredCatalog.length === 0 ? (
            <EmptyStatePanel
              title="Tidak ada indikator yang cocok dengan filter"
              description="Coba ubah kata kunci pencarian atau pilih 'Semua Tipe' untuk melihat seluruh indikator pada bidang ini."
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredCatalog.map((ds) => (
                <IndicatorSparklineCard key={ds.slug} dataset={ds} />
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
