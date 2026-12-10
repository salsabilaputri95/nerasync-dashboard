'use client';

import { Check, Link2, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';

import { ComboBarLineChart } from '@/components/charts/ComboBarLineChart';
import { HorizontalRankChart } from '@/components/charts/HorizontalRankChart';
import { StackedShareChart } from '@/components/charts/StackedShareChart';
import { TreemapDrilldownChart } from '@/components/charts/TreemapDrilldownChart';
import { WaterfallGrowthChart } from '@/components/charts/WaterfallGrowthChart';
import { HierarchicalDataGrid } from '@/components/table/HierarchicalDataGrid';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  EmptyStatePanel,
  ErrorStatePanel,
  RestrictedStatePanel,
  SkeletonCard,
} from '@/components/ui/state-panels';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { KpiMetricCard } from '@/features/datasets/components/KpiMetricCard';
import {
  useDatasetBundle,
  useDatasetFilters,
  useDatasetSelectors,
} from '@/features/datasets/hooks/useDatasetQuery';
import { ApiProblemError } from '@/lib/api/client';
import { buildHierarchicalTableRows } from '@/lib/export/csv';
import { formatCompactIdr, formatGrowthPercent, formatStatNumber } from '@/lib/format/number';
import { resolveEffectiveRegion } from '@/lib/query/selectors';
import {
  DEFAULT_DATASET_FILTER,
  MEASURE_OPTIONS,
  PRICE_BASIS_OPTIONS,
  type MeasureFilter,
  type PriceBasisFilter,
} from '@/lib/query/filter-parsers';

const MEASURE_LABELS: Record<MeasureFilter, string> = {
  nilai: 'Nilai PDRB',
  yoy: 'Pertumbuhan YoY (%)',
  qtq: 'Pertumbuhan QtQ (%)',
  ctc: 'Pertumbuhan CtC (%)',
  distribusi: 'Distribusi (%)',
  sumber_pertumbuhan: 'Sumber Pertumbuhan (% poin)',
  indeks_implisit: 'Indeks Implisit (2010 = 100)',
  laju_implisit: 'Laju Implisit (%)',
};

export interface DatasetAnalyticsViewProps {
  slug: string;
  pageTitle: string;
  pageSubtitle: string;
  defaultBasis?: PriceBasisFilter;
}

export function DatasetAnalyticsView({
  slug,
  pageTitle,
  pageSubtitle,
  defaultBasis = 'ADHK',
}: DatasetAnalyticsViewProps) {
  const [filters, setFilters] = useDatasetFilters();
  const [highlightedCode, setHighlightedCode] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const effectiveFilter = useMemo(
    () => ({
      ...DEFAULT_DATASET_FILTER,
      ...filters,
      basis: filters.basis ?? defaultBasis,
    }),
    [filters, defaultBasis],
  );

  const query = useDatasetBundle(slug, effectiveFilter);
  const bundle = query.data?.bundle;
  const {
    availablePeriods,
    activePeriod,
    kpi,
    comboSeries,
    treemapNodes,
    waterfallItems,
    stackedShare,
    rankedBars,
  } = useDatasetSelectors(bundle, effectiveFilter);

  const tableRows = useMemo(() => {
    if (!bundle) {
      return [];
    }
    return buildHierarchicalTableRows(bundle, availablePeriods, {
      region: resolveEffectiveRegion(bundle, effectiveFilter.region),
      basis: effectiveFilter.basis,
      measure: effectiveFilter.measure,
      q: effectiveFilter.q,
    });
  }, [bundle, availablePeriods, effectiveFilter]);

  const breadcrumbs = useMemo(() => {
    const crumbs = [{ code: '', label: 'Semua Kategori' }];
    if (effectiveFilter.parent && bundle) {
      const parentCls = bundle.classifications.find((c) => c.code === effectiveFilter.parent);
      crumbs.push({
        code: effectiveFilter.parent,
        label: parentCls
          ? `${parentCls.code} · ${parentCls.short_name ?? parentCls.name}`
          : effectiveFilter.parent,
      });
    }
    return crumbs;
  }, [effectiveFilter.parent, bundle]);

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Abaikan bila izin clipboard tidak tersedia.
    }
  };

  const handleResetFilters = () => {
    void setFilters({
      basis: defaultBasis,
      measure: 'nilai',
      year: null,
      quarter: null,
      sector: '',
      parent: '',
      q: '',
    });
    setHighlightedCode(null);
  };

  const isNotFound = query.error instanceof ApiProblemError && query.error.status === 404;
  const isPercentMeasure =
    effectiveFilter.measure !== 'nilai' && effectiveFilter.measure !== 'indeks_implisit';
  const unit = bundle?.dataset.unit ?? 'Miliar Rupiah';
  const measureUnit =
    effectiveFilter.measure === 'indeks_implisit'
      ? 'Indeks (2010 = 100)'
      : isPercentMeasure
        ? '%'
        : unit;

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-5 md:flex-row md:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="info">
              {bundle?.dataset.release_period
                ? `Rilis ${bundle.dataset.release_period}`
                : 'Indikator Publik SINERGI'}
            </Badge>
            {query.data?.mode === 'observations_fallback' && (
              <Badge variant="neutral">Mode Filter Server (&gt; 500 KB)</Badge>
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary md:text-3xl">
            {pageTitle}
          </h1>
          <p className="mt-1 max-w-[70ch] text-sm text-text-secondary md:text-base">
            {pageSubtitle}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleResetFilters}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Reset Filter
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void handleCopyShareUrl()}>
            {copiedLink ? (
              <Check className="h-4 w-4 text-[var(--ui-status-success)]" aria-hidden="true" />
            ) : (
              <Link2 className="h-4 w-4" aria-hidden="true" />
            )}
            {copiedLink ? 'Tautan Tersalin' : 'Salin Tautan'}
          </Button>
        </div>
      </header>

      {/* Toolbar Filter URL (nuqs) */}
      <Card className="no-print p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="select-basis"
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              Basis Harga
            </label>
            <Select
              value={effectiveFilter.basis}
              onValueChange={(val) => {
                const nextBasis = val as PriceBasisFilter;
                if (nextBasis === 'IMPLISIT' && effectiveFilter.measure === 'nilai') {
                  void setFilters({ basis: nextBasis, measure: 'indeks_implisit' });
                } else if (
                  nextBasis !== 'IMPLISIT' &&
                  (effectiveFilter.measure === 'indeks_implisit' ||
                    effectiveFilter.measure === 'laju_implisit')
                ) {
                  void setFilters({ basis: nextBasis, measure: 'nilai' });
                } else {
                  void setFilters({ basis: nextBasis });
                }
              }}
            >
              <SelectTrigger id="select-basis" aria-label="Pilih basis harga">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRICE_BASIS_OPTIONS.map((b) => (
                  <SelectItem key={b} value={b}>
                    {b === 'ADHK'
                      ? 'ADHK (Harga Konstan 2010)'
                      : b === 'ADHB'
                        ? 'ADHB (Harga Berlaku)'
                        : 'Indeks Implisit'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label
              htmlFor="select-measure"
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              Ukuran Indikator
            </label>
            <Select
              value={effectiveFilter.measure}
              onValueChange={(val) => {
                const nextMeasure = val as MeasureFilter;
                if (nextMeasure === 'indeks_implisit' || nextMeasure === 'laju_implisit') {
                  void setFilters({ basis: 'IMPLISIT', measure: nextMeasure });
                } else if (nextMeasure === 'nilai' && effectiveFilter.basis === 'IMPLISIT') {
                  void setFilters({ basis: defaultBasis, measure: nextMeasure });
                } else {
                  void setFilters({ measure: nextMeasure });
                }
              }}
            >
              <SelectTrigger id="select-measure" aria-label="Pilih ukuran indikator">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MEASURE_OPTIONS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {MEASURE_LABELS[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label
              htmlFor="select-period"
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              Periode Tersedia
            </label>
            <Select
              value={activePeriod ? `${activePeriod.year}-${activePeriod.quarter}` : '__empty__'}
              disabled={availablePeriods.length === 0}
              onValueChange={(val) => {
                const [yStr, qStr] = val.split('-');
                const yr = Number.parseInt(yStr ?? '', 10);
                const qtr = Number.parseInt(qStr ?? '', 10);
                if (Number.isFinite(yr) && Number.isFinite(qtr)) {
                  void setFilters({ year: yr, quarter: qtr });
                }
              }}
            >
              <SelectTrigger id="select-period" aria-label="Pilih periode tersedia">
                <SelectValue placeholder="Belum ada periode" />
              </SelectTrigger>
              <SelectContent>
                {availablePeriods.length === 0 ? (
                  <SelectItem value="__empty__" disabled>
                    Belum tersedia
                  </SelectItem>
                ) : (
                  availablePeriods.map((p) => (
                    <SelectItem key={p.label} value={`${p.year}-${p.quarter}`}>
                      {p.label}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label
              htmlFor="select-region"
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              Kode Wilayah
            </label>
            <input
              id="select-region"
              type="text"
              value={effectiveFilter.region}
              onChange={(e) => void setFilters({ region: e.target.value })}
              placeholder="7300"
              className="h-11 w-full rounded-md border border-border-strong bg-surface px-3 font-mono text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
            />
          </div>
        </div>
      </Card>

      {/* 4 UI States (Loading, Restricted/404, Error, Empty) */}
      {query.isLoading ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
          <SkeletonCard className="h-[360px]" />
        </div>
      ) : isNotFound ? (
        <RestrictedStatePanel
          title="Dataset belum dipublikasikan"
          description="Dataset ini belum tersedia untuk publik atau belum pernah dipublikasikan melalui konektor SINERGI. Tim Neraca dapat memublikasikan rilis resmi langsung dari Google Sheets."
        />
      ) : query.isError ? (
        <ErrorStatePanel
          description={query.error instanceof Error ? query.error.message : 'Gagal memuat data.'}
          onRetry={() => void query.refetch()}
        />
      ) : !bundle || availablePeriods.length === 0 ? (
        <EmptyStatePanel
          title="Belum ada periode data yang terisi"
          description="Periode kosong diabaikan secara otomatis. Silakan periksa kembali setelah rilis data publikasi pertama selesai."
          actionLabel="Muat Ulang"
          onAction={() => void query.refetch()}
        />
      ) : (
        <>
          {/* 4 Kartu KPI Ringkas */}
          <section
            aria-label="Ringkasan indikator utama"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <KpiMetricCard
              label={`Total PDRB (${effectiveFilter.basis})`}
              valueDisplay={formatCompactIdr(kpi?.totalValue)}
              unit={unit}
              {...(activePeriod ? { periodLabel: activePeriod.label } : {})}
              {...(kpi ? { figureStatus: kpi.figureStatus } : {})}
              glossaryTitle={effectiveFilter.basis}
              glossarySummary={
                effectiveFilter.basis === 'ADHK'
                  ? 'Atas Dasar Harga Konstan (tahun dasar 2010) untuk mengukur pertumbuhan ekonomi riil bebas inflasi.'
                  : 'Atas Dasar Harga Berlaku mencerminkan nilai tambah bruto menggunakan harga tahun berjalan.'
              }
            />
            <KpiMetricCard
              label="Pertumbuhan YoY"
              valueDisplay={formatGrowthPercent(kpi?.yoyGrowth)}
              unit="Year-on-Year"
              {...(activePeriod ? { periodLabel: activePeriod.label } : {})}
              growthValue={kpi?.yoyGrowth ?? null}
              glossaryTitle="Pertumbuhan YoY"
              glossarySummary="Perbandingan PDRB ADHK terhadap periode yang sama pada tahun sebelumnya."
            />
            <KpiMetricCard
              label="Pertumbuhan QtQ"
              valueDisplay={formatGrowthPercent(kpi?.qtqGrowth)}
              unit="Quarter-to-Quarter"
              {...(activePeriod ? { periodLabel: activePeriod.label } : {})}
              growthValue={kpi?.qtqGrowth ?? null}
              glossaryTitle="Pertumbuhan QtQ"
              glossarySummary="Perbandingan PDRB ADHK terhadap triwulan tepat sebelumnya."
            />
            <KpiMetricCard
              label="Kontributor Terbesar"
              valueDisplay={
                kpi?.topSector ? `${formatStatNumber(kpi.topSector.sharePercent)}%` : '—'
              }
              unit={
                kpi?.topSector ? `${kpi.topSector.code} · ${kpi.topSector.name}` : 'Belum tersedia'
              }
              {...(activePeriod ? { periodLabel: activePeriod.label } : {})}
              glossaryTitle="Struktur Ekonomi"
              glossarySummary="Kategori dengan pangsa kontribusi terbesar pada periode terpilih."
            />
          </section>

          {/* Visualisasi Interaktif + Tabel Hierarki */}
          <Tabs defaultValue="ringkasan">
            <TabsList aria-label="Mode tampilan analitik">
              <TabsTrigger value="ringkasan">Tren &amp; Struktur</TabsTrigger>
              <TabsTrigger value="pertumbuhan">Sumber &amp; Peringkat</TabsTrigger>
              <TabsTrigger value="distribusi">Distribusi 100%</TabsTrigger>
              <TabsTrigger value="tabel">Tabel Hierarki</TabsTrigger>
            </TabsList>

            <TabsContent value="ringkasan" className="grid gap-6 lg:grid-cols-2">
              <ComboBarLineChart
                title={`Tren ${effectiveFilter.basis} & Laju YoY`}
                description="Hanya menampilkan periode yang memiliki observasi valid (Skip Empty Periods)."
                points={comboSeries}
                valueLabel={`PDRB ${effectiveFilter.basis}`}
                growthLabel="Laju YoY (%)"
                unit={unit}
                exportFilename={`${slug}-tren-combo`}
              />
              <TreemapDrilldownChart
                title={`Struktur ${pageTitle} (${activePeriod?.label ?? ''})`}
                description="Klik kategori yang memiliki subsektor untuk drill-down; arahkan kursor untuk linked highlighting."
                nodes={treemapNodes}
                unit={unit}
                breadcrumbs={breadcrumbs}
                onNavigateCrumb={(code) => void setFilters({ parent: code })}
                onDrillDown={(code) => void setFilters({ parent: code })}
                highlightedCode={highlightedCode}
                onHighlightCode={setHighlightedCode}
                exportFilename={`${slug}-treemap`}
              />
            </TabsContent>

            <TabsContent value="pertumbuhan" className="grid gap-6 lg:grid-cols-2">
              <WaterfallGrowthChart
                title={`Sumber Pertumbuhan (${activePeriod?.label ?? ''})`}
                description="Andil masing-masing kategori terhadap total pertumbuhan PDRB (persen poin)."
                items={waterfallItems}
                highlightedCode={highlightedCode}
                onHighlightCode={setHighlightedCode}
                exportFilename={`${slug}-waterfall`}
              />
              <HorizontalRankChart
                title={`Peringkat ${MEASURE_LABELS[effectiveFilter.measure]} (${activePeriod?.label ?? ''})`}
                description="Diurutkan menurun dari nilai/laju tertinggi ke terendah."
                items={rankedBars}
                unitLabel={measureUnit}
                isPercent={isPercentMeasure}
                highlightedCode={highlightedCode}
                onHighlightCode={setHighlightedCode}
                exportFilename={`${slug}-peringkat-${effectiveFilter.measure}`}
              />
            </TabsContent>

            <TabsContent value="distribusi">
              <StackedShareChart
                title="Pergeseran Distribusi Persentase (100%)"
                description="Komposisi relatif kategori utama antar-periode tersedia (palet Okabe-Ito)."
                data={stackedShare}
                exportFilename={`${slug}-distribusi-100`}
              />
            </TabsContent>

            <TabsContent value="tabel">
              <HierarchicalDataGrid
                title={`Tabel Hierarki ${pageTitle} — ${MEASURE_LABELS[effectiveFilter.measure]}`}
                description="Klik panah untuk membuka subkategori; kolom pertama sticky saat digulir horizontal."
                rows={tableRows}
                periods={availablePeriods}
                unit={measureUnit}
                isPercentMeasure={isPercentMeasure}
                exportFilename={`${slug}-${effectiveFilter.basis.toLowerCase()}-${effectiveFilter.measure}`}
                highlightedCode={highlightedCode}
                onHighlightCode={setHighlightedCode}
              />
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
