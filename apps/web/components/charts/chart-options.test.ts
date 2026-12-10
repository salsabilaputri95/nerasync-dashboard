import { describe, expect, it } from 'vitest';

import {
  buildComboBarLineOption,
  buildDivergingInflationBarOption,
  buildEntityShareLineOption,
  buildGrowthLineOption,
  buildHorizontalRankOption,
  buildIndexAreaLineOption,
  buildMultiDomainIndicatorOption,
  buildStackedShareOption,
  buildTreemapOption,
  buildValueTrendOption,
  buildWaterfallOption,
} from './chart-options';
import {
  buildExportWatermarkGraphic,
  OKABE_ITO_PALETTE,
  SINERGI_DARK_THEME,
  SINERGI_LIGHT_THEME,
} from './echarts-setup';

describe('Modular ECharts 5 option builders (Okabe-Ito, Light/Dark, Reduced Motion, BPS Watermark)', () => {
  it('builds Combo Bar/Line option respecting reducedMotion and watermark', () => {
    const opt = buildComboBarLineOption(
      [
        {
          period: { year: 2024, quarter: 0, label: '2024' },
          value: 300,
          growth: 4.8,
          figureStatus: 'tetap',
        },
        {
          period: { year: 2025, quarter: 0, label: '2025' },
          value: 318,
          growth: 6.0,
          figureStatus: 'sementara',
        },
      ],
      {
        theme: 'light',
        reducedMotion: true,
        includeWatermark: true,
        sourceLabel: 'SINERGI SulSel',
        valueLabel: 'PDRB ADHK',
        growthLabel: 'YoY (%)',
        unit: 'Miliar Rp',
      },
    );

    expect(opt.animation).toBe(false);
    expect(opt.color).toEqual([SINERGI_LIGHT_THEME.primary, SINERGI_LIGHT_THEME.accent]);
    const graphic = opt.graphic as { style?: { text?: string } }[];
    expect(graphic[0]?.style?.text).toContain('Sumber: BPS');
  });

  it('builds Treemap option using Okabe-Ito palette and linked highlight border', () => {
    const opt = buildTreemapOption(
      [
        { code: 'C', name: 'Industri', value: 140, sharePercent: 44.03, hasChildren: true },
        { code: 'A', name: 'Pertanian', value: 120, sharePercent: 37.74, hasChildren: false },
      ],
      { theme: 'dark', reducedMotion: false, unit: 'Miliar Rp', highlightedCode: 'C' },
    );

    expect(opt.color).toEqual([...OKABE_ITO_PALETTE]);
    const series = opt.series as {
      data?: { code?: string; itemStyle?: { borderWidth?: number } }[];
    }[];
    expect(series[0]?.data?.[0]?.itemStyle?.borderWidth).toBe(3);
    expect(series[0]?.data?.[1]?.itemStyle?.borderWidth).toBe(2);
  });

  it('builds Waterfall option with diverging positive, negative, and total bar colors', () => {
    const opt = buildWaterfallOption(
      [
        { code: 'C', name: 'Industri', value: 4.3 },
        { code: 'G', name: 'Perdagangan', value: -0.4 },
        { code: 'TOTAL', name: 'Total', value: 3.9, isTotal: true },
      ],
      { theme: 'light', reducedMotion: false },
    );

    const series = opt.series as { data?: { itemStyle?: { color?: string } }[] }[];
    const bars = series[1]?.data ?? [];
    expect(bars[0]?.itemStyle?.color).toBe(SINERGI_LIGHT_THEME.positive);
    expect(bars[1]?.itemStyle?.color).toBe(SINERGI_LIGHT_THEME.negative);
    expect(bars[2]?.itemStyle?.color).toBe(SINERGI_LIGHT_THEME.totalBar);
  });

  it('builds Stacked 100% and Horizontal Rank options cleanly for dark theme', () => {
    const stacked = buildStackedShareOption(
      {
        periods: [{ year: 2025, quarter: 0, label: '2025' }],
        series: [
          { code: 'C', name: 'Industri', values: [60] },
          { code: 'A', name: 'Pertanian', values: [40] },
        ],
      },
      { theme: 'dark', reducedMotion: false },
    );
    expect((stacked.yAxis as { max?: number }).max).toBe(100);

    const ranked = buildHorizontalRankOption(
      [
        { code: 'C', name: 'Industri', value: 6.2, figureStatus: 'tetap' },
        { code: 'G', name: 'Perdagangan', value: -1.1, figureStatus: 'tetap' },
      ],
      { theme: 'dark', reducedMotion: true, unitLabel: '%', isPercent: true },
    );
    const series = ranked.series as { data?: { itemStyle?: { color?: string } }[] }[];
    // Data dibalik agar peringkat tertinggi tampil di paling atas sumbu Y
    expect(series[0]?.data?.[0]?.itemStyle?.color).toBe(SINERGI_DARK_THEME.negative);
    expect(series[0]?.data?.[1]?.itemStyle?.color).toBe(SINERGI_DARK_THEME.positive);
  });

  it('always includes "Sumber: BPS" on exported watermark graphic', () => {
    const wm = buildExportWatermarkGraphic('BPS Provinsi Sulawesi Selatan', 'light');
    expect(wm[0]?.style.text).toBe('BPS Provinsi Sulawesi Selatan');
    const wmAuto = buildExportWatermarkGraphic('SINERGI', 'dark');
    expect(wmAuto[0]?.style.text).toBe('Sumber: BPS — SINERGI');
  });

  it('builds distinct visual options for ADHB, ADHK, YoY Growth (0% line), Implicit Index (100 line), Implicit Inflation, and Entity Share', () => {
    const samplePts = [
      {
        period: { year: 2024, quarter: 0, label: '2024' },
        value: 150.2,
        figureStatus: 'tetap' as const,
        deltaFromPrev: null,
      },
      {
        period: { year: 2025, quarter: 0, label: '2025' },
        value: 158.5,
        figureStatus: 'sementara' as const,
        deltaFromPrev: 5.53,
      },
    ];

    const adhbOpt = buildValueTrendOption(samplePts, {
      theme: 'light',
      reducedMotion: false,
      seriesName: 'PDRB ADHB',
      unit: 'Miliar Rupiah',
      variant: 'adhb',
    });
    expect((adhbOpt.series as unknown[]).length).toBe(1);

    const adhkOpt = buildValueTrendOption(samplePts, {
      theme: 'light',
      reducedMotion: false,
      seriesName: 'PDRB ADHK 2010',
      unit: 'Miliar Rupiah',
      variant: 'adhk',
    });
    expect((adhkOpt.series as unknown[]).length).toBe(2);

    const growthOpt = buildGrowthLineOption(
      [
        { ...samplePts[0]!, value: 5.1 },
        { ...samplePts[1]!, value: -0.6 },
      ],
      { theme: 'light', reducedMotion: true, seriesName: 'Pertumbuhan YoY' },
    );
    const growthSeries = growthOpt.series as { markLine?: { data?: { yAxis?: number }[] } }[];
    expect(growthSeries[0]?.markLine?.data?.[0]?.yAxis).toBe(0);

    const idxOpt = buildIndexAreaLineOption(samplePts, {
      theme: 'dark',
      reducedMotion: false,
      seriesName: 'Indeks Implisit',
      baseYear: 2010,
    });
    const idxSeries = idxOpt.series as { markLine?: { data?: { yAxis?: number }[] } }[];
    expect(idxSeries[0]?.markLine?.data?.[0]?.yAxis).toBe(100);

    const lajuOpt = buildDivergingInflationBarOption(
      [
        { ...samplePts[0]!, value: 2.8 },
        { ...samplePts[1]!, value: -0.4 },
      ],
      { theme: 'light', reducedMotion: false, seriesName: 'Laju Implisit' },
    );
    const lajuSeries = lajuOpt.series as { markLine?: { data?: { yAxis?: number }[] } }[];
    expect(lajuSeries[0]?.markLine?.data?.[0]?.yAxis).toBe(0);

    const shareOpt = buildEntityShareLineOption([{ ...samplePts[0]!, value: 37.13 }], {
      theme: 'light',
      reducedMotion: false,
      seriesName: 'Porsi Makassar',
    });
    expect((shareOpt.yAxis as { min?: number }).min).toBe(0);
  });

  it('builds unit-safe multi-domain indicator options without currency bleed on non-Rupiah units', () => {
    const pts = [
      {
        period: { year: 2023, quarter: 0, label: '2023' },
        value: 8.7,
        figureStatus: 'tetap' as const,
        deltaFromPrev: null,
      },
      {
        period: { year: 2024, quarter: 0, label: '2024' },
        value: 8.06,
        figureStatus: 'tetap' as const,
        deltaFromPrev: -0.64,
      },
    ];

    const pctOpt = buildMultiDomainIndicatorOption(pts, {
      theme: 'light',
      reducedMotion: true,
      isMobile: false,
      seriesName: 'Sulawesi Selatan',
      unit: 'Persen',
      indicatorType: 'percent',
    }) as { series: { type: string }[]; yAxis: { name: string } };
    expect(pctOpt.series[0]?.type).toBe('line');
    expect(pctOpt.yAxis.name).toBe('Persen');

    const countOpt = buildMultiDomainIndicatorOption(pts, {
      theme: 'light',
      reducedMotion: true,
      isMobile: false,
      seriesName: 'Sulawesi Selatan',
      unit: 'Ribu Jiwa',
      indicatorType: 'count',
    }) as { series: { type: string }[]; yAxis: { name: string } };
    expect(countOpt.series[0]?.type).toBe('bar');
    expect(countOpt.yAxis.name).toBe('Ribu Jiwa');

    const rankOpt = buildHorizontalRankOption(
      [{ code: '7371', name: 'Makassar', value: 1450, figureStatus: 'tetap' }],
      {
        theme: 'light',
        reducedMotion: true,
        isMobile: false,
        unitLabel: 'Ribu Jiwa',
        isPercent: false,
        isCurrency: false,
      },
    ) as { xAxis: { axisLabel: { formatter: (v: number) => string } } };
    expect(rankOpt.xAxis.axisLabel.formatter(1450)).not.toContain('Rp');
  });
});
