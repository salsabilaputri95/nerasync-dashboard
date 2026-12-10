'use client';

import { Check, Link2, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  buildHorizontalRankOption,
  buildMultiDomainIndicatorOption,
} from '@/components/charts/chart-options';
import { ChartWrapper } from '@/components/charts/ChartWrapper';
import { useChartRuntimePrefs } from '@/components/charts/useChartRuntimePrefs';
import { HierarchicalDataGrid } from '@/components/table/HierarchicalDataGrid';
import { useTheme } from '@/components/theme/ThemeProvider';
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
import { KpiMetricCard } from '@/features/datasets/components/KpiMetricCard';
import { useDatasetFilters } from '@/features/datasets/hooks/useDatasetQuery';
import type { DataBundleResponse, FigureStatus } from '@/lib/api/client';
import { formatIndicatorHeadline, getIndicatorTypeMeta } from '@/lib/content/domains';
import { buildHierarchicalTableRows } from '@/lib/export/csv';
import { formatGrowthPercent, formatStatNumber } from '@/lib/format/number';
import {
  selectAvailablePeriods,
  type HorizontalRankDatum,
  type IndicatorSeriesPoint,
} from '@/lib/query/selectors';

export interface SingleIndicatorAnalyticsViewProps {
  bundle: DataBundleResponse;
}

/**
 * Tampilan analitik interaktif untuk indikator sektoral/sosial non-PDRB
 * (Kemiskinan, Ketenagakerjaan, Pendidikan, Kesehatan, Kependudukan, IPG, IKK, dll.).
 * Langsung menampilkan tren seluruh periode tersedia + perbandingan 24 Kab/Kota + tabel CSV.
 */
export function SingleIndicatorAnalyticsView({ bundle }: SingleIndicatorAnalyticsViewProps) {
  const { theme } = useTheme();
  const { reducedMotion, isMobile } = useChartRuntimePrefs();
  const [filters, setFilters] = useDatasetFilters();
  const [highlightedCode, setHighlightedCode] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const { dataset } = bundle;
  const indType = dataset.indicator_type ?? 'count';
  const typeMeta = getIndicatorTypeMeta(indType);
  const isPercent = indType === 'percent' || indType === 'growth';

  const allPeriods = useMemo(
    () => selectAvailablePeriods(bundle.observations),
    [bundle.observations],
  );
  const selectedPeriod =
    filters.year !== null ? (allPeriods.find((p) => p.year === filters.year) ?? null) : null;
  const activePeriod = selectedPeriod ?? allPeriods[allPeriods.length - 1] ?? null;

  const entityOptions = useMemo(
    () =>
      [...bundle.classifications]
        .filter((c) => c.level === 1 && c.code !== '7300')
        .sort((a, b) => a.sort_order - b.sort_order),
    [bundle.classifications],
  );

  const selectedEntityCode = filters.sector || '7300';
  const selectedEntityName = useMemo(() => {
    const found = bundle.classifications.find((c) => c.code === selectedEntityCode);
    return found ? found.name : 'Provinsi Sulawesi Selatan';
  }, [bundle.classifications, selectedEntityCode]);

  // Seri tren seluruh periode untuk entitas terpilih (atau agregat eksak bila 7300 kosong)
  const trendSeries: IndicatorSeriesPoint[] = useMemo(() => {
    const direct = new Map<string, { value: number; status: FigureStatus }>();
    const sumByPeriod = new Map<string, { sum: number; count: number; status: FigureStatus }>();

    for (const obs of bundle.observations) {
      if (typeof obs.value !== 'number' || !Number.isFinite(obs.value)) continue;
      const k = `${obs.period_year}-${obs.period_quarter}`;
      if (obs.classification_code === selectedEntityCode) {
        direct.set(k, { value: obs.value, status: obs.figure_status });
      }
      if (obs.classification_code !== '7300') {
        const prev = sumByPeriod.get(k);
        sumByPeriod.set(k, {
          sum: (prev?.sum ?? 0) + obs.value,
          count: (prev?.count ?? 0) + 1,
          status: prev?.status ?? obs.figure_status,
        });
      }
    }

    const raw = allPeriods
      .map((p) => {
        const k = `${p.year}-${p.quarter}`;
        const hit = direct.get(k);
        if (hit) {
          return { period: p, value: hit.value, figureStatus: hit.status };
        }
        if (selectedEntityCode === '7300') {
          const agg = sumByPeriod.get(k);
          if (agg && agg.count > 0) {
            const val =
              indType === 'count' || indType === 'nominal'
                ? Number(agg.sum.toFixed(2))
                : Number((agg.sum / agg.count).toFixed(2));
            return { period: p, value: val, figureStatus: agg.status };
          }
        }
        return null;
      })
      .filter(
        (x): x is { period: (typeof allPeriods)[0]; value: number; figureStatus: FigureStatus } =>
          Boolean(x),
      );

    const byKey = new Map(raw.map((r) => [`${r.period.year}-${r.period.quarter}`, r.value]));
    return raw.map((pt) => {
      const prev = byKey.get(`${pt.period.year - 1}-${pt.period.quarter}`);
      let deltaFromPrev: number | null = null;
      if (prev !== undefined) {
        deltaFromPrev = isPercent
          ? Number((pt.value - prev).toFixed(2))
          : prev !== 0
            ? Number((((pt.value - prev) / Math.abs(prev)) * 100).toFixed(2))
            : null;
      }
      return { ...pt, deltaFromPrev };
    });
  }, [bundle.observations, allPeriods, selectedEntityCode, indType, isPercent]);

  // Peringkat 24 Kabupaten/Kota pada periode aktif
  const kabKotaRanking: HorizontalRankDatum[] = useMemo(() => {
    if (!activePeriod) return [];
    const byCode = new Map(bundle.classifications.map((c) => [c.code, c]));
    const list: HorizontalRankDatum[] = [];
    for (const obs of bundle.observations) {
      if (typeof obs.value !== 'number' || !Number.isFinite(obs.value)) continue;
      if (obs.period_year !== activePeriod.year || obs.period_quarter !== activePeriod.quarter)
        continue;
      if (obs.classification_code === '7300' || obs.classification_code === 'TOTAL') continue;
      const cls = byCode.get(obs.classification_code);
      list.push({
        code: obs.classification_code,
        name: cls?.short_name ?? cls?.name ?? obs.classification_code,
        value: obs.value,
        figureStatus: obs.figure_status,
      });
    }
    return list.sort((a, b) => b.value - a.value);
  }, [bundle.observations, bundle.classifications, activePeriod]);

  const activePoint = useMemo(() => {
    if (!activePeriod) return null;
    return (
      trendSeries.find(
        (pt) => pt.period.year === activePeriod.year && pt.period.quarter === activePeriod.quarter,
      ) ?? null
    );
  }, [trendSeries, activePeriod]);

  const unitLower = dataset.unit.toLowerCase();
  const isCurrencyUnit =
    unitLower.includes('rupiah') || unitLower.includes('rp/') || unitLower.startsWith('rp ');

  // Opsi ECharts tren disesuaikan otomatis dengan karakteristik indikator dan satuan aktual
  const trendOption = useMemo(() => {
    if (trendSeries.length === 0) return null;
    return buildMultiDomainIndicatorOption(trendSeries, {
      theme,
      reducedMotion,
      isMobile,
      includeWatermark: false,
      seriesName: selectedEntityName,
      unit: dataset.unit,
      indicatorType: indType,
    });
  }, [trendSeries, theme, reducedMotion, isMobile, indType, selectedEntityName, dataset.unit]);

  const rankOption = useMemo(() => {
    if (kabKotaRanking.length === 0) return null;
    return buildHorizontalRankOption(kabKotaRanking, {
      theme,
      reducedMotion,
      isMobile,
      unitLabel: dataset.unit,
      isPercent,
      isCurrency: isCurrencyUnit,
      signedPercent: indType === 'growth',
      highlightedCode,
      includeWatermark: false,
    });
  }, [
    kabKotaRanking,
    theme,
    reducedMotion,
    isMobile,
    dataset.unit,
    isPercent,
    isCurrencyUnit,
    indType,
    highlightedCode,
  ]);

  const tablePeriods = useMemo(
    () => (selectedPeriod ? [selectedPeriod] : allPeriods),
    [selectedPeriod, allPeriods],
  );
  const tableRows = useMemo(
    () =>
      buildHierarchicalTableRows(bundle, tablePeriods, {
        region: '',
        basis: 'NA' as never,
        measure: 'nilai',
        q: '',
      }),
    [bundle, tablePeriods],
  );

  // Perbaikan fallback baris bila price_basis = 'NA' (buildHierarchicalTableRows memfilter basis pada measure='nilai')
  const effectiveTableRows = useMemo(() => {
    if (tableRows.some((r) => Object.values(r.valuesByPeriod).some((v) => v !== null))) {
      return tableRows;
    }
    const normalizedBundle: DataBundleResponse = {
      ...bundle,
      observations: bundle.observations.map((o) => ({ ...o, price_basis: 'ADHK' })),
    };
    return buildHierarchicalTableRows(normalizedBundle, tablePeriods, {
      region: '',
      basis: 'ADHK',
      measure: 'nilai',
      q: '',
    });
  }, [tableRows, bundle, tablePeriods]);

  const topRegency = kabKotaRanking[0] ?? null;
  const bottomRegency = kabKotaRanking[kabKotaRanking.length - 1] ?? null;
  const rangeLabel =
    allPeriods.length > 0
      ? `${allPeriods[0]?.label}–${allPeriods[allPeriods.length - 1]?.label}`
      : '';

  return (
    <div className="space-y-6">
      {/* Toolbar Filter Periode & Wilayah */}
      <Card className="no-print p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:max-w-2xl">
            <div>
              <label
                htmlFor="single-select-period"
                className="mb-1.5 block text-xs font-medium text-text-secondary"
              >
                Filter Periode
              </label>
              <Select
                value={selectedPeriod ? String(selectedPeriod.year) : '__all__'}
                onValueChange={(val) =>
                  void setFilters({ year: val === '__all__' ? null : Number(val), quarter: null })
                }
              >
                <SelectTrigger id="single-select-period" aria-label="Pilih periode tersedia">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Semua Periode ({rangeLabel})</SelectItem>
                  {[...allPeriods].reverse().map((p) => (
                    <SelectItem key={p.label} value={String(p.year)}>
                      Tahun {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label
                htmlFor="single-select-entity"
                className="mb-1.5 block text-xs font-medium text-text-secondary"
              >
                Wilayah (Provinsi / Kabupaten / Kota)
              </label>
              <Select
                value={selectedEntityCode}
                onValueChange={(val) => void setFilters({ sector: val === '7300' ? '' : val })}
              >
                <SelectTrigger id="single-select-entity" aria-label="Pilih wilayah">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="7300">Provinsi Sulawesi Selatan (7300)</SelectItem>
                  {entityOptions.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code} · {c.short_name ?? c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void setFilters({ year: null, quarter: null, sector: '' })}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reset Filter
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(window.location.href);
                  setCopiedLink(true);
                  window.setTimeout(() => setCopiedLink(false), 2000);
                } catch {
                  // abaikan
                }
              }}
            >
              {copiedLink ? (
                <Check className="h-4 w-4 text-[var(--ui-status-success)]" aria-hidden="true" />
              ) : (
                <Link2 className="h-4 w-4" aria-hidden="true" />
              )}
              {copiedLink ? 'Tersalin' : 'Salin Tautan'}
            </Button>
          </div>
        </div>
      </Card>

      {/* 4 Kartu Ringkasan KPI */}
      <section
        aria-label="Ringkasan angka utama indikator"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <KpiMetricCard
          label={selectedEntityName}
          valueDisplay={formatIndicatorHeadline(activePoint?.value, indType, dataset.unit)}
          unit={dataset.unit}
          {...(activePeriod ? { periodLabel: activePeriod.label } : {})}
          {...(activePoint ? { figureStatus: activePoint.figureStatus } : {})}
          glossaryTitle={typeMeta.badgeLabel}
          glossarySummary={dataset.plain_summary ?? dataset.description ?? 'Indikator resmi BPS.'}
        />
        <KpiMetricCard
          label="Perubahan vs Tahun Lalu"
          valueDisplay={
            activePoint?.deltaFromPrev !== null && activePoint?.deltaFromPrev !== undefined
              ? isPercent
                ? `${activePoint.deltaFromPrev >= 0 ? '+' : ''}${formatStatNumber(activePoint.deltaFromPrev, 2)} poin`
                : formatGrowthPercent(activePoint.deltaFromPrev)
              : '—'
          }
          unit={isPercent ? 'Selisih Poin Persen' : 'Perubahan (%)'}
          {...(activePeriod ? { periodLabel: activePeriod.label } : {})}
          growthValue={activePoint?.deltaFromPrev ?? null}
          glossaryTitle="Perubahan Tahunan"
          glossarySummary="Dihitung langsung terhadap tahun tepat sebelumnya apabila tersedia (tidak diinterpolasi melewati tahun kosong)."
        />
        <KpiMetricCard
          label="Tertinggi Kab/Kota"
          valueDisplay={formatIndicatorHeadline(topRegency?.value, indType, dataset.unit)}
          unit={topRegency ? `${topRegency.code} · ${topRegency.name}` : '—'}
          {...(activePeriod ? { periodLabel: activePeriod.label } : {})}
          glossaryTitle="Nilai Tertinggi"
          glossarySummary="Kabupaten/Kota dengan capaian angka terbesar pada periode terpilih."
        />
        <KpiMetricCard
          label="Terendah Kab/Kota"
          valueDisplay={formatIndicatorHeadline(bottomRegency?.value, indType, dataset.unit)}
          unit={bottomRegency ? `${bottomRegency.code} · ${bottomRegency.name}` : '—'}
          {...(activePeriod ? { periodLabel: activePeriod.label } : {})}
          glossaryTitle="Nilai Terendah"
          glossarySummary="Kabupaten/Kota dengan capaian angka terkecil pada periode terpilih."
        />
      </section>

      {/* 2 Grafik Interaktif Berdampingan: Tren Seluruh Periode + Perbandingan 24 Kab/Kota */}
      <div className="grid gap-6 lg:grid-cols-2">
        <ChartWrapper
          title={`Tren ${rangeLabel} — ${selectedEntityName}`}
          description={
            dataset.plain_summary ?? 'Menampilkan seluruh periode terisi (Skip Empty Periods).'
          }
          option={trendOption}
          exportFilename={`${dataset.slug}-tren`}
          headerExtra={
            <div className="mt-1 flex flex-wrap gap-2">
              <Badge variant={typeMeta.badgeVariant}>{typeMeta.badgeLabel}</Badge>
              <Badge variant="neutral">Satuan: {dataset.unit}</Badge>
            </div>
          }
        />

        <ChartWrapper
          title={`Perbandingan Kabupaten/Kota (${activePeriod?.label ?? ''})`}
          description="Diurutkan menurun dari nilai tertinggi ke terendah antar 24 Kabupaten/Kota."
          option={rankOption}
          exportFilename={`${dataset.slug}-peringkat-${activePeriod?.label ?? 'latest'}`}
          heightClassName="h-[460px] md:h-[520px]"
          onHighlightCode={setHighlightedCode}
        />
      </div>

      {/* Tabel Data Lengkap + Ekspor CSV Aman */}
      <HierarchicalDataGrid
        title={`Tabel Data ${dataset.title}`}
        description="Seluruh Kabupaten/Kota dan periode terisi; ekspor CSV aman dari formula injection."
        rows={effectiveTableRows}
        periods={tablePeriods}
        unit={dataset.unit}
        isPercentMeasure={isPercent}
        exportFilename={`${dataset.slug}-${selectedPeriod ? selectedPeriod.label : 'semua-periode'}`}
        highlightedCode={highlightedCode}
        onHighlightCode={setHighlightedCode}
      />
    </div>
  );
}
