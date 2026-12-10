'use client';

import { Check, Link2, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';

import { ComboBarLineChart } from '@/components/charts/ComboBarLineChart';
import { HorizontalRankChart } from '@/components/charts/HorizontalRankChart';
import { SixIndicatorGrid } from '@/components/charts/SixIndicatorGrid';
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
import {
  DEFAULT_DATASET_FILTER,
  MEASURE_OPTIONS,
  PRICE_BASIS_OPTIONS,
  type MeasureFilter,
  type PriceBasisFilter,
} from '@/lib/query/filter-parsers';
import { resolveEffectiveRegion, resolveTotalClassificationCode } from '@/lib/query/selectors';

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
    comboSeries,
    treemapNodes,
    waterfallItems,
    rankedBars,
    sixIndicators,
  } = useDatasetSelectors(bundle, effectiveFilter);

  const tableRows = useMemo(() => {
    if (!bundle) {
      return [];
    }
    const targetPeriods = sixIndicators?.selectedPeriod
      ? [sixIndicators.selectedPeriod]
      : availablePeriods;
    return buildHierarchicalTableRows(bundle, targetPeriods, {
      region: resolveEffectiveRegion(bundle, effectiveFilter.region),
      basis: effectiveFilter.basis,
      measure: effectiveFilter.measure,
      q: effectiveFilter.q,
    });
  }, [bundle, availablePeriods, sixIndicators?.selectedPeriod, effectiveFilter]);

  const entityOptions = useMemo(() => {
    if (!bundle) {
      return [];
    }
    const totalCode = resolveTotalClassificationCode(bundle.classifications);
    return bundle.classifications
      .filter((c) => c.level === 1 && c.code !== totalCode)
      .sort((a, b) => a.sort_order - b.sort_order);
  }, [bundle]);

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
  const baseYear = bundle?.dataset.base_year ?? 2010;
  const measureUnit =
    effectiveFilter.measure === 'indeks_implisit'
      ? `Indeks (${baseYear} = 100)`
      : isPercentMeasure
        ? '%'
        : unit;

  const isKabKota = bundle?.dataset.classification_scheme === 'PDRB_KABKOTA';
  const periodSelectValue =
    effectiveFilter.year !== null && sixIndicators?.selectedPeriod
      ? `${sixIndicators.selectedPeriod.year}-${sixIndicators.selectedPeriod.quarter}`
      : '__all__';
  const allPeriodRangeLabel =
    availablePeriods.length > 0
      ? `Semua Periode (${availablePeriods[0]?.label}–${availablePeriods[availablePeriods.length - 1]?.label})`
      : 'Semua Periode';

  const summary = sixIndicators?.summary;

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
            {sixIndicators?.selectedPeriod && (
              <Badge variant="warning">Fokus Periode: {sixIndicators.selectedPeriod.label}</Badge>
            )}
            {query.data?.mode === 'observations_fallback' && (
              <Badge variant="neutral">Mode Filter Server (&gt; 500 KB)</Badge>
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary md:text-3xl">
            {pageTitle}
          </h1>
          <p className="mt-1 max-w-[72ch] text-sm text-text-secondary md:text-base">
            {pageSubtitle}
          </p>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          {sixIndicators?.selectedPeriod && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void setFilters({ year: null, quarter: null })}
            >
              Tampilkan Semua Periode
            </Button>
          )}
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

      {/* Toolbar Filter URL (nuqs) — Default Semua Periode agar seluruh data langsung terlihat */}
      <Card className="no-print p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="select-period"
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              Filter Periode
            </label>
            <Select
              value={periodSelectValue}
              disabled={availablePeriods.length === 0}
              onValueChange={(val) => {
                if (val === '__all__') {
                  void setFilters({ year: null, quarter: null });
                  return;
                }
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
                <SelectItem value="__all__">{allPeriodRangeLabel}</SelectItem>
                {[...availablePeriods].reverse().map((p) => (
                  <SelectItem key={p.label} value={`${p.year}-${p.quarter}`}>
                    Periode {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label
              htmlFor="select-entity"
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              {isKabKota ? 'Wilayah (Kabupaten/Kota)' : 'Sektor / Kategori'}
            </label>
            <Select
              value={effectiveFilter.sector || '__all__'}
              disabled={entityOptions.length === 0}
              onValueChange={(val) => void setFilters({ sector: val === '__all__' ? '' : val })}
            >
              <SelectTrigger
                id="select-entity"
                aria-label={isKabKota ? 'Pilih kabupaten atau kota' : 'Pilih sektor atau kategori'}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">
                  {isKabKota ? 'Semua 24 Kab/Kota (Total Sulsel)' : 'Semua Kategori (Total PDRB)'}
                </SelectItem>
                {entityOptions.map((c) => (
                  <SelectItem key={c.code} value={c.code}>
                    {c.code} · {c.short_name ?? c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label
              htmlFor="select-basis"
              className="mb-1.5 block text-xs font-medium text-text-secondary"
            >
              Basis Harga (Tabel &amp; Peringkat)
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
                      ? `ADHK (Harga Konstan ${baseYear})`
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
              Ukuran Indikator (Tabel &amp; Peringkat)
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
        </div>
      </Card>

      {/* 4 UI States wajib: Loading, Restricted/404, Error, Empty */}
      {query.isLoading && (
        <div className="space-y-6" aria-busy="true">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard className="h-32" />
            <SkeletonCard className="h-32" />
            <SkeletonCard className="h-32" />
            <SkeletonCard className="h-32" />
            <SkeletonCard className="h-32" />
            <SkeletonCard className="h-32" />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <SkeletonCard className="h-[360px]" />
            <SkeletonCard className="h-[360px]" />
          </div>
        </div>
      )}

      {!query.isLoading && isNotFound && (
        <RestrictedStatePanel
          title="Dataset belum dipublikasikan"
          description="Dataset ini belum tersedia untuk publik atau belum pernah dipublikasikan melalui konektor SINERGI. Tim Neraca dapat memublikasikan rilis resmi langsung dari Google Sheets."
        />
      )}

      {!query.isLoading && query.isError && !isNotFound && (
        <ErrorStatePanel
          title="Gagal memuat data indikator"
          description={
            query.error instanceof Error
              ? query.error.message
              : 'Koneksi ke API publik sedang mengalami kendala sementara.'
          }
          onRetry={() => void query.refetch()}
        />
      )}

      {!query.isLoading && !query.isError && bundle && availablePeriods.length === 0 && (
        <EmptyStatePanel
          title="Belum ada periode data yang terisi"
          description="Dataset telah terdaftar, namun seluruh periode masih kosong sehingga tidak ditampilkan pada grafik maupun tabel (aturan Skip Empty Periods)."
        />
      )}

      {!query.isLoading &&
        !query.isError &&
        bundle &&
        sixIndicators &&
        availablePeriods.length > 0 && (
          <>
            {/* 6 Kartu Ringkasan KPI Utama (ADHB, ADHK, Distribusi, YoY, Indeks Implisit, Laju Implisit) */}
            <section
              aria-label="Ringkasan enam indikator utama PDRB"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
            >
              <KpiMetricCard
                label="1. PDRB ADHB (Harga Berlaku)"
                valueDisplay={formatCompactIdr(summary?.adhb?.value ?? null)}
                unit={unit}
                {...(summary?.period ? { periodLabel: summary.period.label } : {})}
                {...(summary?.adhb ? { figureStatus: summary.adhb.figureStatus } : {})}
                growthValue={summary?.adhb?.deltaPercent ?? null}
                glossaryTitle="PDRB ADHB (Nilai Nominal)"
                glossarySummary="Nilai tambah bruto menggunakan harga berlaku tahun berjalan. Mencerminkan besaran ekonomi nominal termasuk perubahan harga."
              />
              <KpiMetricCard
                label={`2. PDRB ADHK (Konstan ${baseYear})`}
                valueDisplay={formatCompactIdr(summary?.adhk?.value ?? null)}
                unit={unit}
                {...(summary?.period ? { periodLabel: summary.period.label } : {})}
                {...(summary?.adhk ? { figureStatus: summary.adhk.figureStatus } : {})}
                growthValue={summary?.adhk?.deltaPercent ?? null}
                glossaryTitle={`PDRB ADHK (Harga Konstan ${baseYear})`}
                glossarySummary={`Nilai tambah bruto memakai harga tetap tahun dasar ${baseYear} untuk mengukur volume output riil bebas inflasi.`}
              />
              <KpiMetricCard
                label="3. Distribusi Persentase"
                valueDisplay={
                  summary?.distribusi
                    ? `${formatStatNumber(summary.distribusi.sharePercent, 2)}%`
                    : '—'
                }
                unit={
                  summary?.distribusi
                    ? `${summary.distribusi.code} · ${summary.distribusi.name}`
                    : 'Struktur Ekonomi'
                }
                {...(summary?.period ? { periodLabel: summary.period.label } : {})}
                glossaryTitle="Distribusi Persentase (%)"
                glossarySummary="Peranan relatif wilayah atau kategori ekonomi terhadap total PDRB ADHB (skala total 100%)."
              />
              <KpiMetricCard
                label="4. Pertumbuhan Ekonomi (YoY)"
                valueDisplay={formatGrowthPercent(summary?.yoy?.value ?? null)}
                unit="Year-on-Year (Riil)"
                {...(summary?.period ? { periodLabel: summary.period.label } : {})}
                {...(summary?.yoy ? { figureStatus: summary.yoy.figureStatus } : {})}
                growthValue={summary?.yoy?.value ?? null}
                glossaryTitle="Pertumbuhan Ekonomi (YoY %)"
                glossarySummary="Persentase perubahan volume ekonomi riil (ADHK) terhadap periode sama tahun sebelumnya."
              />
              <KpiMetricCard
                label={`5. Indeks Implisit (${baseYear} = 100)`}
                valueDisplay={
                  summary?.indeksImplisit ? formatStatNumber(summary.indeksImplisit.value, 2) : '—'
                }
                unit={`Basis ${baseYear} = 100`}
                {...(summary?.period ? { periodLabel: summary.period.label } : {})}
                {...(summary?.indeksImplisit
                  ? { figureStatus: summary.indeksImplisit.figureStatus }
                  : {})}
                glossaryTitle="Indeks Implisit PDRB"
                glossarySummary={`Rasio (ADHB ÷ ADHK) × 100 yang menunjukkan akumulasi perubahan tingkat harga produsen dibanding tahun dasar ${baseYear}.`}
              />
              <KpiMetricCard
                label="6. Laju Implisit (Inflasi PDRB)"
                valueDisplay={formatGrowthPercent(summary?.lajuImplisit?.value ?? null)}
                unit="Inflasi Produsen (%)"
                {...(summary?.period ? { periodLabel: summary.period.label } : {})}
                {...(summary?.lajuImplisit
                  ? { figureStatus: summary.lajuImplisit.figureStatus }
                  : {})}
                growthValue={summary?.lajuImplisit?.value ?? null}
                glossaryTitle="Laju Implisit (%)"
                glossarySummary="Persentase perubahan Indeks Implisit dibanding tahun sebelumnya yang mencerminkan tingkat inflasi di tingkat produsen."
              />
            </section>

            {/* 6 Chart Interaktif Indikator Utama — Tampil Langsung Seluruh Periode Tersedia */}
            <SixIndicatorGrid
              slug={slug}
              unit={unit}
              baseYear={baseYear}
              overview={sixIndicators}
              highlightedCode={highlightedCode}
              onHighlightCode={setHighlightedCode}
            />

            {/* Eksplorasi Mendalam: Tabel Hierarki + Unduh CSV, Treemap, Peringkat, Sumber Pertumbuhan */}
            <section aria-labelledby="deep-dive-heading" className="space-y-4 pt-2">
              <div>
                <h2
                  id="deep-dive-heading"
                  className="text-lg font-bold tracking-tight text-text-primary md:text-xl"
                >
                  Eksplorasi Mendalam &amp; Tabel Data
                </h2>
                <p className="text-xs text-text-secondary md:text-sm">
                  Telusuri struktur hierarki, peringkat wilayah/sektor, sumber pertumbuhan, dan
                  unduh tabel CSV aman sesuai filter di atas.
                </p>
              </div>

              <Tabs defaultValue="tabel">
                <TabsList aria-label="Mode tampilan analisis mendalam">
                  <TabsTrigger value="tabel">Tabel Hierarki &amp; CSV</TabsTrigger>
                  <TabsTrigger value="struktur">Treemap Struktur</TabsTrigger>
                  <TabsTrigger value="peringkat">Peringkat &amp; Sumber</TabsTrigger>
                  <TabsTrigger value="combo">Komparasi ADHK &amp; YoY</TabsTrigger>
                </TabsList>

                <TabsContent value="tabel">
                  <HierarchicalDataGrid
                    title={`Tabel Hierarki ${pageTitle} — ${MEASURE_LABELS[effectiveFilter.measure]}`}
                    description="Klik panah untuk membuka subkategori; kolom pertama sticky saat digulir horizontal."
                    rows={tableRows}
                    periods={
                      sixIndicators.selectedPeriod
                        ? [sixIndicators.selectedPeriod]
                        : availablePeriods
                    }
                    unit={measureUnit}
                    isPercentMeasure={isPercentMeasure}
                    exportFilename={`${slug}-${effectiveFilter.basis.toLowerCase()}-${effectiveFilter.measure}`}
                    highlightedCode={highlightedCode}
                    onHighlightCode={setHighlightedCode}
                  />
                </TabsContent>

                <TabsContent value="struktur">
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

                <TabsContent value="peringkat" className="grid gap-6 lg:grid-cols-2">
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
                  <WaterfallGrowthChart
                    title={`Sumber Pertumbuhan (${activePeriod?.label ?? ''})`}
                    description="Andil masing-masing kategori terhadap total pertumbuhan PDRB (persen poin)."
                    items={waterfallItems}
                    highlightedCode={highlightedCode}
                    onHighlightCode={setHighlightedCode}
                    exportFilename={`${slug}-waterfall`}
                  />
                </TabsContent>

                <TabsContent value="combo">
                  <ComboBarLineChart
                    title={`Tren ${effectiveFilter.basis} & Laju YoY (${sixIndicators.entityLabel})`}
                    description="Hanya menampilkan periode yang memiliki observasi valid (Skip Empty Periods)."
                    points={comboSeries}
                    valueLabel={`PDRB ${effectiveFilter.basis}`}
                    growthLabel="Laju YoY (%)"
                    unit={unit}
                    exportFilename={`${slug}-tren-combo`}
                  />
                </TabsContent>
              </Tabs>
            </section>
          </>
        )}
    </div>
  );
}
