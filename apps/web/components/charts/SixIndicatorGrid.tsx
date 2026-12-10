'use client';

import { useMemo } from 'react';

import { useTheme } from '@/components/theme/ThemeProvider';
import { Badge } from '@/components/ui/badge';
import { formatCompactIdr, formatGrowthPercent, formatStatNumber } from '@/lib/format/number';
import type { SixIndicatorOverview } from '@/lib/query/selectors';
import {
  buildDivergingInflationBarOption,
  buildEntityShareLineOption,
  buildGrowthLineOption,
  buildHorizontalRankOption,
  buildIndexAreaLineOption,
  buildStackedShareOption,
  buildValueTrendOption,
} from './chart-options';
import { ChartWrapper } from './ChartWrapper';
import { useChartRuntimePrefs } from './useChartRuntimePrefs';

export interface SixIndicatorGridProps {
  slug: string;
  unit: string;
  baseYear?: number | null;
  overview: SixIndicatorOverview;
  highlightedCode?: string | null;
  onHighlightCode?: (code: string | null) => void;
}

/**
 * Grid 6 Chart Interaktif Indikator Utama PDRB (ADHB, ADHK, Distribusi, YoY, Indeks Implisit, Laju Implisit).
 * - Default ("Semua Periode"): menampilkan tren seluruh periode tersedia langsung tanpa harus memilih periode.
 * - Jika pengguna memilih periode tertentu: menampilkan perbandingan lintas wilayah/sektor pada periode terpilih.
 */
export function SixIndicatorGrid({
  slug,
  unit,
  baseYear,
  overview,
  highlightedCode,
  onHighlightCode,
}: SixIndicatorGridProps) {
  const { theme } = useTheme();
  const { reducedMotion, isMobile } = useChartRuntimePrefs();
  const isPeriodFocused = Boolean(overview.selectedPeriod);
  const periodRangeLabel =
    overview.allPeriods.length > 0
      ? `${overview.allPeriods[0]?.label}–${overview.allPeriods[overview.allPeriods.length - 1]?.label}`
      : '';
  const focusLabel = overview.selectedPeriod?.label ?? periodRangeLabel;
  const isSpecificEntity =
    overview.distribusiEntitySeries.length > 0 &&
    overview.entityCode !== 'TOTAL' &&
    overview.entityCode !== '7300';
  const showCrossEntity = isPeriodFocused && !isSpecificEntity;

  const baseParams = useMemo(
    () => ({
      theme,
      reducedMotion,
      isMobile,
      includeWatermark: false,
    }),
    [theme, reducedMotion, isMobile],
  );

  // 1. ADHB (Nilai Nominal)
  const adhbOption = useMemo(() => {
    if (showCrossEntity) {
      const top = overview.periodComparison.adhb.slice(0, 12);
      if (top.length === 0) return null;
      return buildHorizontalRankOption(top, {
        ...baseParams,
        unitLabel: `ADHB (${unit})`,
        isPercent: false,
        ...(highlightedCode !== undefined ? { highlightedCode } : {}),
      });
    }
    if (overview.adhbSeries.length === 0) return null;
    return buildValueTrendOption(overview.adhbSeries, {
      ...baseParams,
      seriesName: `PDRB ADHB (${overview.entityLabel})`,
      unit,
      variant: 'adhb',
    });
  }, [showCrossEntity, overview, baseParams, unit, highlightedCode]);

  // 2. ADHK (Nilai Riil Tahun Dasar)
  const adhkOption = useMemo(() => {
    if (showCrossEntity) {
      const top = overview.periodComparison.adhk.slice(0, 12);
      if (top.length === 0) return null;
      return buildHorizontalRankOption(top, {
        ...baseParams,
        unitLabel: `ADHK ${baseYear ?? 2010} (${unit})`,
        isPercent: false,
        ...(highlightedCode !== undefined ? { highlightedCode } : {}),
      });
    }
    if (overview.adhkSeries.length === 0) return null;
    return buildValueTrendOption(overview.adhkSeries, {
      ...baseParams,
      seriesName: `PDRB ADHK ${baseYear ?? 2010} (${overview.entityLabel})`,
      unit,
      variant: 'adhk',
    });
  }, [showCrossEntity, overview, baseParams, unit, baseYear, highlightedCode]);

  // 3. Distribusi (%)
  const distribusiOption = useMemo(() => {
    if (showCrossEntity) {
      const top = overview.periodComparison.distribusi.slice(0, 12);
      if (top.length === 0) return null;
      return buildHorizontalRankOption(top, {
        ...baseParams,
        unitLabel: 'Distribusi (%)',
        isPercent: true,
        ...(highlightedCode !== undefined ? { highlightedCode } : {}),
      });
    }
    if (isSpecificEntity && overview.distribusiEntitySeries.length > 0) {
      return buildEntityShareLineOption(overview.distribusiEntitySeries, {
        ...baseParams,
        seriesName: `Porsi Distribusi ${overview.entityLabel} (%)`,
      });
    }
    if (overview.distribusiShare.periods.length === 0) return null;
    return buildStackedShareOption(overview.distribusiShare, baseParams);
  }, [showCrossEntity, isSpecificEntity, overview, baseParams, highlightedCode]);

  // 4. Pertumbuhan Ekonomi (YoY %)
  const yoyOption = useMemo(() => {
    if (showCrossEntity) {
      const top = overview.periodComparison.yoy.slice(0, 12);
      if (top.length === 0) return null;
      return buildHorizontalRankOption(top, {
        ...baseParams,
        unitLabel: 'Pertumbuhan YoY (%)',
        isPercent: true,
        ...(highlightedCode !== undefined ? { highlightedCode } : {}),
      });
    }
    if (overview.yoySeries.length === 0) return null;
    return buildGrowthLineOption(overview.yoySeries, {
      ...baseParams,
      seriesName: `Pertumbuhan YoY (${overview.entityLabel})`,
    });
  }, [showCrossEntity, overview, baseParams, highlightedCode]);

  // 5. Indeks Implisit (2010 = 100)
  const indeksOption = useMemo(() => {
    if (showCrossEntity) {
      const top = overview.periodComparison.indeksImplisit.slice(0, 12);
      if (top.length === 0) return null;
      return buildHorizontalRankOption(top, {
        ...baseParams,
        unitLabel: `Indeks (${baseYear ?? 2010}=100)`,
        isPercent: false,
        ...(highlightedCode !== undefined ? { highlightedCode } : {}),
      });
    }
    if (overview.indeksImplisitSeries.length === 0) return null;
    return buildIndexAreaLineOption(overview.indeksImplisitSeries, {
      ...baseParams,
      seriesName: `Indeks Implisit (${overview.entityLabel})`,
      baseYear: baseYear ?? 2010,
    });
  }, [showCrossEntity, overview, baseParams, baseYear, highlightedCode]);

  // 6. Laju Implisit (%)
  const lajuImplisitOption = useMemo(() => {
    if (showCrossEntity) {
      const top = overview.periodComparison.lajuImplisit.slice(0, 12);
      if (top.length === 0) return null;
      return buildHorizontalRankOption(top, {
        ...baseParams,
        unitLabel: 'Laju Implisit (%)',
        isPercent: true,
        ...(highlightedCode !== undefined ? { highlightedCode } : {}),
      });
    }
    if (overview.lajuImplisitSeries.length === 0) return null;
    return buildDivergingInflationBarOption(overview.lajuImplisitSeries, {
      ...baseParams,
      seriesName: `Laju Implisit (${overview.entityLabel})`,
    });
  }, [showCrossEntity, overview, baseParams, highlightedCode]);

  const { summary } = overview;

  return (
    <section aria-labelledby="six-indicators-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2
            id="six-indicators-heading"
            className="text-lg font-bold tracking-tight text-text-primary md:text-xl"
          >
            6 Indikator Utama PDRB ({showCrossEntity ? `Perbandingan ${focusLabel}` : focusLabel})
          </h2>
          <p className="text-xs text-text-secondary md:text-sm">
            {showCrossEntity
              ? `Menampilkan perbandingan lintas wilayah/kategori pada periode ${focusLabel}. Pilih "Semua Periode" untuk kembali melihat tren ${periodRangeLabel}.`
              : `Seluruh 6 indikator utama tampil langsung lintas ${overview.allPeriods.length} periode tersedia (${periodRangeLabel}, tahun kosong otomatis dilewati) dengan skala terpisah antara nominal, riil, distribusi (%), pertumbuhan (%), dan indeks.`}
          </p>
        </div>
        {overview.isAggregateComputed && !isSpecificEntity && (
          <Badge variant="neutral">Agregat Total dari Komponen Level-1</Badge>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1. ADHB */}
        <ChartWrapper
          title={`1. PDRB ADHB — Harga Berlaku (${focusLabel})`}
          description="Nilai ekonomi nominal memakai harga tahun berjalan (mencerminkan besaran ekonomi termasuk perubahan harga)."
          option={adhbOption}
          exportFilename={`${slug}-01-adhb`}
          emptyMessage="Belum ada observasi ADHB pada pilihan ini."
          {...(onHighlightCode ? { onHighlightCode } : {})}
          headerExtra={
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="info">Nilai Nominal · {unit}</Badge>
              {summary.adhb && (
                <span className="font-semibold tabular-nums text-text-primary">
                  {formatCompactIdr(summary.adhb.value)} ({summary.period?.label})
                  {summary.adhb.deltaPercent !== null && (
                    <span className="ml-1.5 text-text-secondary">
                      · {formatGrowthPercent(summary.adhb.deltaPercent)} vs thn lalu
                    </span>
                  )}
                </span>
              )}
            </div>
          }
        />

        {/* 2. ADHK */}
        <ChartWrapper
          title={`2. PDRB ADHK ${baseYear ?? 2010} — Harga Konstan (${focusLabel})`}
          description={`Nilai ekonomi riil dengan harga tetap tahun dasar ${baseYear ?? 2010}, sehingga pertumbuhan volume produksi terlihat murni tanpa efek inflasi.`}
          option={adhkOption}
          exportFilename={`${slug}-02-adhk`}
          emptyMessage="Belum ada observasi ADHK pada pilihan ini."
          {...(onHighlightCode ? { onHighlightCode } : {})}
          headerExtra={
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="success">
                Nilai Riil {baseYear ?? 2010} · {unit}
              </Badge>
              {summary.adhk && (
                <span className="font-semibold tabular-nums text-text-primary">
                  {formatCompactIdr(summary.adhk.value)} ({summary.period?.label})
                </span>
              )}
            </div>
          }
        />

        {/* 3. Distribusi */}
        <ChartWrapper
          title={`3. Distribusi Persentase / Struktur Ekonomi (${focusLabel})`}
          description="Menunjukkan porsi kontribusi (%) masing-masing wilayah atau kategori terhadap total PDRB ADHB (total 100%)."
          option={distribusiOption}
          exportFilename={`${slug}-03-distribusi`}
          emptyMessage="Belum ada observasi distribusi persentase pada pilihan ini."
          {...(onHighlightCode ? { onHighlightCode } : {})}
          headerExtra={
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="neutral">Komposisi / Struktur · %</Badge>
              {summary.distribusi && (
                <span className="font-semibold tabular-nums text-text-primary">
                  {isSpecificEntity ? 'Porsi' : 'Terbesar'}: {summary.distribusi.name}{' '}
                  {formatStatNumber(summary.distribusi.sharePercent, 2)}%
                </span>
              )}
            </div>
          }
        />

        {/* 4. Pertumbuhan Ekonomi (YoY) */}
        <ChartWrapper
          title={`4. Pertumbuhan Ekonomi — Laju YoY (${focusLabel})`}
          description="Persentase kenaikan atau kontraksi ekonomi riil (ADHK) dibanding tahun sebelumnya. Garis putus-putus menandai batas 0%."
          option={yoyOption}
          exportFilename={`${slug}-04-pertumbuhan-yoy`}
          emptyMessage="Belum ada observasi pertumbuhan YoY pada pilihan ini."
          {...(onHighlightCode ? { onHighlightCode } : {})}
          headerExtra={
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <Badge variant={summary.yoy && summary.yoy.value < 0 ? 'warning' : 'success'}>
                Laju Pertumbuhan Riil · % YoY
              </Badge>
              {summary.yoy && (
                <span className="font-semibold tabular-nums text-text-primary">
                  {summary.yoy.value >= 0 ? '▲ ' : '▼ '}
                  {formatGrowthPercent(summary.yoy.value)} ({summary.period?.label})
                </span>
              )}
            </div>
          }
        />

        {/* 5. Indeks Implisit */}
        <ChartWrapper
          title={`5. Indeks Implisit PDRB (${baseYear ?? 2010} = 100) (${focusLabel})`}
          description={`Rasio (ADHB ÷ ADHK) × 100 yang menunjukkan akumulasi perkembangan tingkat harga produsen dibanding tahun dasar ${baseYear ?? 2010} (bukan persentase/Rupiah).`}
          option={indeksOption}
          exportFilename={`${slug}-05-indeks-implisit`}
          emptyMessage="Belum ada observasi Indeks Implisit pada pilihan ini."
          {...(onHighlightCode ? { onHighlightCode } : {})}
          headerExtra={
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="info">Indeks Harga · {baseYear ?? 2010} = 100</Badge>
              {summary.indeksImplisit && (
                <span className="font-semibold tabular-nums text-text-primary">
                  {formatStatNumber(summary.indeksImplisit.value, 2)} ({summary.period?.label})
                </span>
              )}
            </div>
          }
        />

        {/* 6. Laju Implisit */}
        <ChartWrapper
          title={`6. Laju Implisit — Inflasi PDRB (${focusLabel})`}
          description="Persentase perubahan Indeks Implisit dari tahun ke tahun — menggambarkan tekanan inflasi dari sisi produsen. Garis putus-putus menandai 0%."
          option={lajuImplisitOption}
          exportFilename={`${slug}-06-laju-implisit`}
          emptyMessage="Belum ada observasi Laju Implisit pada pilihan ini."
          {...(onHighlightCode ? { onHighlightCode } : {})}
          headerExtra={
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="warning">Inflasi Sisi Produsen · % Implisit</Badge>
              {summary.lajuImplisit && (
                <span className="font-semibold tabular-nums text-text-primary">
                  {summary.lajuImplisit.value >= 0 ? '▲ ' : '▼ '}
                  {formatGrowthPercent(summary.lajuImplisit.value)} ({summary.period?.label})
                </span>
              )}
            </div>
          }
        />
      </div>
    </section>
  );
}
