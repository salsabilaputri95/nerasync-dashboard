import type { EChartsCoreOption } from 'echarts/core';

import type { ThemeMode } from '@/components/theme/ThemeProvider';
import { formatCompactIdr, formatGrowthPercent, formatStatNumber } from '@/lib/format/number';
import type {
  ComboPoint,
  HorizontalRankDatum,
  IndicatorSeriesPoint,
  StackedShareResult,
  TreemapNodeDatum,
  WaterfallDatum,
} from '@/lib/query/selectors';
import {
  buildExportWatermarkGraphic,
  getChartThemePalette,
  OKABE_ITO_PALETTE,
} from './echarts-setup';

export interface BaseChartBuildParams {
  theme: ThemeMode;
  reducedMotion: boolean;
  sourceLabel?: string;
  includeWatermark?: boolean;
  isMobile?: boolean;
}

function baseAnimation(reducedMotion: boolean) {
  return {
    animation: !reducedMotion,
    animationDuration: reducedMotion ? 0 : 280,
  };
}

function baseTooltip(theme: ThemeMode) {
  const p = getChartThemePalette(theme);
  return {
    backgroundColor: p.tooltipBg,
    borderColor: p.tooltipBorder,
    borderWidth: 1,
    textStyle: {
      color: p.textPrimary,
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: 12,
    },
  };
}

/** 1. Combo Bar (Nilai PDRB) + Line (Laju Pertumbuhan %). */
export function buildComboBarLineOption(
  points: readonly ComboPoint[],
  params: BaseChartBuildParams & { valueLabel: string; growthLabel: string; unit: string },
): EChartsCoreOption {
  const p = getChartThemePalette(params.theme);
  const labels = points.map((pt) => pt.period.label);
  const values = points.map((pt) => pt.value);
  const growths = points.map((pt) => pt.growth);

  return {
    ...baseAnimation(params.reducedMotion),
    color: [p.primary, p.accent],
    tooltip: {
      ...baseTooltip(params.theme),
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      valueFormatter: (val: unknown) => (typeof val === 'number' ? formatStatNumber(val) : '—'),
    },
    legend: {
      top: 0,
      textStyle: { color: p.textSecondary, fontSize: 12 },
    },
    grid: {
      top: 38,
      left: params.isMobile ? 54 : 72,
      right: params.isMobile ? 44 : 56,
      bottom: params.includeWatermark ? 40 : 28,
    },
    xAxis: {
      type: 'category',
      data: labels,
      axisLine: { lineStyle: { color: p.axisLine } },
      axisLabel: { color: p.textMuted, fontSize: 11 },
    },
    yAxis: [
      {
        type: 'value',
        name: params.unit,
        nameTextStyle: { color: p.textMuted, fontSize: 11 },
        splitLine: { lineStyle: { color: p.gridLine } },
        axisLabel: {
          color: p.textMuted,
          fontSize: 11,
          formatter: (val: number) =>
            params.isMobile ? formatCompactIdr(val) : formatStatNumber(val, 0),
        },
      },
      {
        type: 'value',
        name: '%',
        nameTextStyle: { color: p.textMuted, fontSize: 11 },
        splitLine: { show: false },
        axisLabel: {
          color: p.textMuted,
          fontSize: 11,
          formatter: (val: number) => `${formatStatNumber(val, 1)}%`,
        },
      },
    ],
    series: [
      {
        name: params.valueLabel,
        type: 'bar',
        yAxisIndex: 0,
        barMaxWidth: 36,
        itemStyle: { borderRadius: [4, 4, 0, 0] },
        data: values,
      },
      {
        name: params.growthLabel,
        type: 'line',
        yAxisIndex: 1,
        smooth: false,
        symbolSize: 7,
        lineStyle: { width: 2.5 },
        data: growths,
      },
    ],
    ...(params.includeWatermark
      ? {
          graphic: buildExportWatermarkGraphic(params.sourceLabel ?? 'BPS — SINERGI', params.theme),
        }
      : {}),
  };
}

/** 2. Treemap Struktur Ekonomi dengan palet Okabe-Ito & dukungan drill-down. */
export function buildTreemapOption(
  nodes: readonly TreemapNodeDatum[],
  params: BaseChartBuildParams & { unit: string; highlightedCode?: string | null },
): EChartsCoreOption {
  const p = getChartThemePalette(params.theme);

  const data = nodes.map((node, idx) => {
    const color = OKABE_ITO_PALETTE[idx % OKABE_ITO_PALETTE.length] ?? '#004A8F';
    const isLightBlock = color === '#E69F00' || color === '#56B4E9';
    const isHighlighted = params.highlightedCode === node.code;

    return {
      name: node.name,
      value: node.value,
      code: node.code,
      sharePercent: node.sharePercent,
      hasChildren: node.hasChildren,
      itemStyle: {
        color,
        borderColor: isHighlighted ? p.textPrimary : p.background,
        borderWidth: isHighlighted ? 3 : 2,
        gapWidth: 2,
      },
      label: {
        color: isLightBlock ? '#0F172A' : '#FFFFFF',
      },
    };
  });

  return {
    ...baseAnimation(params.reducedMotion),
    color: [...OKABE_ITO_PALETTE],
    tooltip: {
      ...baseTooltip(params.theme),
      trigger: 'item',
      formatter: (info: unknown) => {
        const item = info as {
          name?: string;
          value?: number;
          data?: { sharePercent?: number; code?: string };
        };
        const share =
          typeof item.data?.sharePercent === 'number'
            ? `${formatStatNumber(item.data.sharePercent)}%`
            : '—';
        return [
          `<strong>${item.name ?? ''}</strong>`,
          `Nilai: ${formatStatNumber(item.value)} ${params.unit}`,
          `Kontribusi: ${share}`,
        ].join('<br/>');
      },
    },
    series: [
      {
        name: 'Struktur Ekonomi',
        type: 'treemap',
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        top: 8,
        left: 8,
        right: 8,
        bottom: params.includeWatermark ? 28 : 8,
        label: {
          show: true,
          formatter: '{b}',
          fontSize: 12,
          fontWeight: 600,
          overflow: 'truncate',
        },
        data,
      },
    ],
    ...(params.includeWatermark
      ? {
          graphic: buildExportWatermarkGraphic(params.sourceLabel ?? 'BPS — SINERGI', params.theme),
        }
      : {}),
  };
}

/** 3. Waterfall Sumber Pertumbuhan (positif hijau, negatif merah, total biru BPS). */
export function buildWaterfallOption(
  items: readonly WaterfallDatum[],
  params: BaseChartBuildParams & { highlightedCode?: string | null },
): EChartsCoreOption {
  const p = getChartThemePalette(params.theme);
  const categories = items.map((item) => item.name);

  const helperBase: number[] = [];
  const barValues: {
    value: number;
    code: string;
    rawValue: number;
    itemStyle: {
      color: string;
      borderRadius: number[];
      borderColor?: string;
      borderWidth?: number;
    };
  }[] = [];

  let running = 0;
  for (const item of items) {
    const isHighlighted = params.highlightedCode === item.code;
    if (item.isTotal) {
      const start = item.value >= 0 ? 0 : item.value;
      helperBase.push(start);
      barValues.push({
        value: Math.abs(item.value),
        code: item.code,
        rawValue: item.value,
        itemStyle: {
          color: p.totalBar,
          borderRadius: [4, 4, 4, 4],
          ...(isHighlighted ? { borderColor: p.textPrimary, borderWidth: 2 } : {}),
        },
      });
    } else if (item.value >= 0) {
      helperBase.push(running);
      running += item.value;
      barValues.push({
        value: item.value,
        code: item.code,
        rawValue: item.value,
        itemStyle: {
          color: p.positive,
          borderRadius: [4, 4, 0, 0],
          ...(isHighlighted ? { borderColor: p.textPrimary, borderWidth: 2 } : {}),
        },
      });
    } else {
      running += item.value;
      helperBase.push(running);
      barValues.push({
        value: Math.abs(item.value),
        code: item.code,
        rawValue: item.value,
        itemStyle: {
          color: p.negative,
          borderRadius: [0, 0, 4, 4],
          ...(isHighlighted ? { borderColor: p.textPrimary, borderWidth: 2 } : {}),
        },
      });
    }
  }

  return {
    ...baseAnimation(params.reducedMotion),
    tooltip: {
      ...baseTooltip(params.theme),
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (list: unknown) => {
        const arr = Array.isArray(list) ? list : [];
        const visible = arr.find(
          (entry) => (entry as { seriesName?: string }).seriesName === 'Sumber Pertumbuhan',
        ) as { name?: string; data?: { rawValue?: number } } | undefined;
        if (!visible) {
          return '';
        }
        return `<strong>${visible.name ?? ''}</strong><br/>Kontribusi: ${formatGrowthPercent(visible.data?.rawValue)}`;
      },
    },
    grid: {
      top: 24,
      left: params.isMobile ? 44 : 56,
      right: 16,
      bottom: params.includeWatermark ? 54 : 42,
    },
    xAxis: {
      type: 'category',
      data: categories,
      axisLine: { lineStyle: { color: p.axisLine } },
      axisLabel: {
        color: p.textMuted,
        fontSize: 11,
        interval: 0,
        rotate: params.isMobile ? 28 : 14,
      },
    },
    yAxis: {
      type: 'value',
      name: '% poin',
      nameTextStyle: { color: p.textMuted, fontSize: 11 },
      splitLine: { lineStyle: { color: p.gridLine } },
      axisLabel: {
        color: p.textMuted,
        fontSize: 11,
        formatter: (val: number) => `${formatStatNumber(val, 1)}%`,
      },
    },
    series: [
      {
        name: 'Basis',
        type: 'bar',
        stack: 'waterfall',
        silent: true,
        itemStyle: { borderColor: 'transparent', color: 'transparent' },
        emphasis: { itemStyle: { borderColor: 'transparent', color: 'transparent' } },
        data: helperBase,
      },
      {
        name: 'Sumber Pertumbuhan',
        type: 'bar',
        stack: 'waterfall',
        barMaxWidth: 38,
        data: barValues,
      },
    ],
    ...(params.includeWatermark
      ? {
          graphic: buildExportWatermarkGraphic(params.sourceLabel ?? 'BPS — SINERGI', params.theme),
        }
      : {}),
  };
}

/** 4. Stacked Bar 100% Pergeseran Distribusi Sektor/Komponen (Okabe-Ito). */
export function buildStackedShareOption(
  data: StackedShareResult,
  params: BaseChartBuildParams,
): EChartsCoreOption {
  const p = getChartThemePalette(params.theme);

  return {
    ...baseAnimation(params.reducedMotion),
    color: [...OKABE_ITO_PALETTE],
    tooltip: {
      ...baseTooltip(params.theme),
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      valueFormatter: (val: unknown) =>
        typeof val === 'number' ? `${formatStatNumber(val)}%` : '—',
    },
    legend: {
      top: 0,
      type: 'scroll',
      textStyle: { color: p.textSecondary, fontSize: 11 },
    },
    grid: {
      top: 38,
      left: 48,
      right: 16,
      bottom: params.includeWatermark ? 40 : 28,
    },
    xAxis: {
      type: 'category',
      data: data.periods.map((pt) => pt.label),
      axisLine: { lineStyle: { color: p.axisLine } },
      axisLabel: { color: p.textMuted, fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 100,
      splitLine: { lineStyle: { color: p.gridLine } },
      axisLabel: {
        color: p.textMuted,
        fontSize: 11,
        formatter: (val: number) => `${val}%`,
      },
    },
    series: data.series.map((s) => ({
      name: s.name,
      type: 'bar',
      stack: 'share100',
      barMaxWidth: 42,
      emphasis: { focus: 'series' },
      data: s.values,
    })),
    ...(params.includeWatermark
      ? {
          graphic: buildExportWatermarkGraphic(params.sourceLabel ?? 'BPS — SINERGI', params.theme),
        }
      : {}),
  };
}

/** 5. Horizontal Bar Peringkat (terurut menurun, warna divergen untuk nilai negatif/positif). */
export function buildHorizontalRankOption(
  items: readonly HorizontalRankDatum[],
  params: BaseChartBuildParams & {
    unitLabel: string;
    isPercent?: boolean;
    /** Default true agar kompatibel dengan PDRB (Rp); set false untuk satuan non-Rupiah. */
    isCurrency?: boolean;
    /** Default true (+x,xx%) untuk laju pertumbuhan; set false untuk tingkat persentase (x,xx%). */
    signedPercent?: boolean;
    highlightedCode?: string | null;
  },
): EChartsCoreOption {
  const p = getChartThemePalette(params.theme);
  const reversed = [...items].reverse();
  const isCurrency = params.isCurrency ?? true;
  const signedPercent = params.signedPercent ?? true;

  const formatAxisVal = (val: number) => {
    if (params.isPercent) {
      return `${formatStatNumber(val, 1)}%`;
    }
    if (isCurrency) {
      return formatCompactIdr(val);
    }
    if (Math.abs(val) >= 1_000_000) {
      return `${formatStatNumber(val / 1_000_000, 1)} jt`;
    }
    if (Math.abs(val) >= 1_000) {
      return `${formatStatNumber(val / 1_000, 1)} rb`;
    }
    return formatStatNumber(val, Math.abs(val) < 10 ? 1 : 0);
  };

  return {
    ...baseAnimation(params.reducedMotion),
    tooltip: {
      ...baseTooltip(params.theme),
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      valueFormatter: (val: unknown) => {
        if (typeof val !== 'number') {
          return '—';
        }
        if (params.isPercent) {
          return signedPercent ? formatGrowthPercent(val) : `${formatStatNumber(val, 2)}%`;
        }
        return `${formatStatNumber(val, 2)} ${params.unitLabel}`;
      },
    },
    grid: {
      top: 12,
      left: params.isMobile ? 112 : 168,
      right: 28,
      bottom: params.includeWatermark ? 42 : 28,
    },
    xAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: p.gridLine } },
      axisLabel: {
        color: p.textMuted,
        fontSize: 11,
        formatter: formatAxisVal,
      },
    },
    yAxis: {
      type: 'category',
      data: reversed.map((item) => item.name),
      axisLine: { lineStyle: { color: p.axisLine } },
      axisLabel: {
        color: p.textSecondary,
        fontSize: 11,
        width: params.isMobile ? 100 : 154,
        overflow: 'truncate',
      },
    },
    series: [
      {
        name: params.unitLabel,
        type: 'bar',
        barMaxWidth: 22,
        data: reversed.map((item) => {
          const isHighlighted = params.highlightedCode === item.code;
          const color = params.isPercent ? (item.value >= 0 ? p.positive : p.negative) : p.primary;
          return {
            value: item.value,
            code: item.code,
            itemStyle: {
              color,
              borderRadius: item.value >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4],
              ...(isHighlighted ? { borderColor: p.textPrimary, borderWidth: 2 } : {}),
            },
          };
        }),
      },
    ],
    ...(params.includeWatermark
      ? {
          graphic: buildExportWatermarkGraphic(params.sourceLabel ?? 'BPS — SINERGI', params.theme),
        }
      : {}),
  };
}

/**
 * 6. Grafik Nilai Nominal (ADHB) / Nilai Riil (ADHK) lintas seluruh periode tersedia.
 * Membedakan ADHB (batang biru nominal) vs ADHK (batang teal + garis tren riil).
 */
export function buildValueTrendOption(
  points: readonly IndicatorSeriesPoint[],
  params: BaseChartBuildParams & {
    seriesName: string;
    unit: string;
    variant: 'adhb' | 'adhk';
  },
): EChartsCoreOption {
  const p = getChartThemePalette(params.theme);
  const barColor =
    params.variant === 'adhb' ? p.primary : params.theme === 'dark' ? '#34D399' : '#009E73';
  const lineColor = params.theme === 'dark' ? '#A7F3D0' : '#046C4E';

  return {
    ...baseAnimation(params.reducedMotion),
    color: [barColor, lineColor],
    tooltip: {
      ...baseTooltip(params.theme),
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (raw: unknown) => {
        const list = Array.isArray(raw) ? raw : [raw];
        const first = list[0] as { dataIndex?: number } | undefined;
        const pt = first?.dataIndex !== undefined ? points[first.dataIndex] : undefined;
        if (!pt) {
          return '';
        }
        const deltaStr =
          pt.deltaFromPrev !== null
            ? `<br/>Perubahan vs thn lalu: <strong>${formatGrowthPercent(pt.deltaFromPrev)}</strong>`
            : '';
        return `<strong>${pt.period.label}</strong><br/>${params.seriesName}: <strong>${formatStatNumber(pt.value, 2)} ${params.unit}</strong>${deltaStr}`;
      },
    },
    legend: {
      top: 0,
      textStyle: { color: p.textSecondary, fontSize: 11 },
    },
    grid: {
      top: 36,
      left: params.isMobile ? 54 : 74,
      right: 16,
      bottom: params.includeWatermark ? 40 : 28,
    },
    xAxis: {
      type: 'category',
      data: points.map((pt) => pt.period.label),
      axisLine: { lineStyle: { color: p.axisLine } },
      axisLabel: { color: p.textMuted, fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: params.unit,
      nameTextStyle: { color: p.textMuted, fontSize: 11 },
      splitLine: { lineStyle: { color: p.gridLine } },
      axisLabel: {
        color: p.textMuted,
        fontSize: 11,
        formatter: (val: number) =>
          params.isMobile ? formatCompactIdr(val) : formatStatNumber(val, 0),
      },
    },
    series: [
      {
        name: params.seriesName,
        type: 'bar',
        barMaxWidth: 34,
        itemStyle: {
          color: barColor,
          borderRadius: [4, 4, 0, 0],
          opacity: params.variant === 'adhk' ? 0.82 : 0.94,
        },
        data: points.map((pt) => pt.value),
      },
      ...(params.variant === 'adhk'
        ? [
            {
              name: 'Arah Tren Riil',
              type: 'line',
              smooth: false,
              symbol: 'circle',
              symbolSize: 6,
              lineStyle: { width: 2.2, color: lineColor },
              itemStyle: { color: lineColor },
              data: points.map((pt) => pt.value),
            },
          ]
        : []),
    ],
    ...(params.includeWatermark
      ? {
          graphic: buildExportWatermarkGraphic(params.sourceLabel ?? 'BPS — SINERGI', params.theme),
        }
      : {}),
  };
}

/**
 * 7. Grafik Garis Pertumbuhan Ekonomi (YoY %) dengan garis batas 0% dan penanda positif/negatif.
 */
export function buildGrowthLineOption(
  points: readonly IndicatorSeriesPoint[],
  params: BaseChartBuildParams & { seriesName: string },
): EChartsCoreOption {
  const p = getChartThemePalette(params.theme);

  return {
    ...baseAnimation(params.reducedMotion),
    color: [p.positive],
    tooltip: {
      ...baseTooltip(params.theme),
      trigger: 'axis',
      formatter: (raw: unknown) => {
        const list = Array.isArray(raw) ? raw : [raw];
        const first = list[0] as { dataIndex?: number } | undefined;
        const pt = first?.dataIndex !== undefined ? points[first.dataIndex] : undefined;
        if (!pt) {
          return '';
        }
        const statusTag = pt.value >= 0 ? '▲ Tumbuh' : '▼ Kontraksi';
        return `<strong>${pt.period.label}</strong><br/>${params.seriesName}: <strong>${formatGrowthPercent(pt.value)}</strong> (${statusTag})`;
      },
    },
    legend: {
      top: 0,
      textStyle: { color: p.textSecondary, fontSize: 11 },
    },
    grid: {
      top: 36,
      left: params.isMobile ? 46 : 56,
      right: 18,
      bottom: params.includeWatermark ? 40 : 28,
    },
    xAxis: {
      type: 'category',
      data: points.map((pt) => pt.period.label),
      axisLine: { lineStyle: { color: p.axisLine } },
      axisLabel: { color: p.textMuted, fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: '% YoY',
      nameTextStyle: { color: p.textMuted, fontSize: 11 },
      splitLine: { lineStyle: { color: p.gridLine } },
      axisLabel: {
        color: p.textMuted,
        fontSize: 11,
        formatter: (val: number) => `${formatStatNumber(val, 1)}%`,
      },
    },
    series: [
      {
        name: params.seriesName,
        type: 'line',
        smooth: false,
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: { width: 2.5, color: p.positive },
        label: {
          show: !params.isMobile && points.length <= 12,
          position: 'top',
          fontSize: 10,
          color: p.textSecondary,
          formatter: (d: { value?: unknown }) =>
            typeof d.value === 'number' ? formatGrowthPercent(d.value) : '',
        },
        data: points.map((pt) => ({
          value: pt.value,
          itemStyle: { color: pt.value >= 0 ? p.positive : p.negative },
        })),
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { type: 'dashed', color: p.axisLine, width: 1.5 },
          label: { formatter: '0%', color: p.textMuted, fontSize: 10 },
          data: [{ yAxis: 0 }],
        },
      },
    ],
    ...(params.includeWatermark
      ? {
          graphic: buildExportWatermarkGraphic(params.sourceLabel ?? 'BPS — SINERGI', params.theme),
        }
      : {}),
  };
}

/**
 * 8. Grafik Garis Indeks Implisit (2010 = 100) dengan area tipis & garis referensi basis 100.
 * Secara visual terpisah jelas dari nilai Rupiah dan persentase.
 */
export function buildIndexAreaLineOption(
  points: readonly IndicatorSeriesPoint[],
  params: BaseChartBuildParams & { seriesName: string; baseYear?: number },
): EChartsCoreOption {
  const p = getChartThemePalette(params.theme);
  const indexColor = params.theme === 'dark' ? '#C084FC' : '#7C3AED';
  const areaColor = params.theme === 'dark' ? 'rgba(192,132,252,0.16)' : 'rgba(124,58,237,0.12)';
  const baseYr = params.baseYear ?? 2010;
  const minVal = points.reduce((acc, pt) => Math.min(acc, pt.value), 100);
  const yMin = Math.floor(Math.min(100, minVal) / 10) * 10;

  return {
    ...baseAnimation(params.reducedMotion),
    color: [indexColor],
    tooltip: {
      ...baseTooltip(params.theme),
      trigger: 'axis',
      formatter: (raw: unknown) => {
        const list = Array.isArray(raw) ? raw : [raw];
        const first = list[0] as { dataIndex?: number } | undefined;
        const pt = first?.dataIndex !== undefined ? points[first.dataIndex] : undefined;
        if (!pt) {
          return '';
        }
        return `<strong>${pt.period.label}</strong><br/>${params.seriesName}: <strong>${formatStatNumber(pt.value, 2)}</strong> (${baseYr} = 100)`;
      },
    },
    legend: {
      top: 0,
      textStyle: { color: p.textSecondary, fontSize: 11 },
    },
    grid: {
      top: 36,
      left: params.isMobile ? 48 : 60,
      right: 18,
      bottom: params.includeWatermark ? 40 : 28,
    },
    xAxis: {
      type: 'category',
      data: points.map((pt) => pt.period.label),
      axisLine: { lineStyle: { color: p.axisLine } },
      axisLabel: { color: p.textMuted, fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: `Indeks (${baseYr}=100)`,
      min: yMin,
      nameTextStyle: { color: p.textMuted, fontSize: 11 },
      splitLine: { lineStyle: { color: p.gridLine } },
      axisLabel: {
        color: p.textMuted,
        fontSize: 11,
        formatter: (val: number) => formatStatNumber(val, 0),
      },
    },
    series: [
      {
        name: params.seriesName,
        type: 'line',
        smooth: true,
        symbol: 'diamond',
        symbolSize: 8,
        lineStyle: { width: 2.5, color: indexColor },
        itemStyle: { color: indexColor },
        areaStyle: { color: areaColor },
        data: points.map((pt) => pt.value),
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { type: 'dashed', color: p.axisLine, width: 1.4 },
          label: { formatter: `Basis ${baseYr} = 100`, color: p.textMuted, fontSize: 10 },
          data: [{ yAxis: 100 }],
        },
      },
    ],
    ...(params.includeWatermark
      ? {
          graphic: buildExportWatermarkGraphic(params.sourceLabel ?? 'BPS — SINERGI', params.theme),
        }
      : {}),
  };
}

/**
 * 9. Grafik Batang Divergen Laju Implisit / Inflasi PDRB (%) dengan garis referensi 0%.
 */
export function buildDivergingInflationBarOption(
  points: readonly IndicatorSeriesPoint[],
  params: BaseChartBuildParams & { seriesName: string },
): EChartsCoreOption {
  const p = getChartThemePalette(params.theme);
  const posColor = params.theme === 'dark' ? '#FB923C' : '#D55E00';
  const negColor = params.theme === 'dark' ? '#60A5FA' : '#0072B2';

  return {
    ...baseAnimation(params.reducedMotion),
    color: [posColor],
    tooltip: {
      ...baseTooltip(params.theme),
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (raw: unknown) => {
        const list = Array.isArray(raw) ? raw : [raw];
        const first = list[0] as { dataIndex?: number } | undefined;
        const pt = first?.dataIndex !== undefined ? points[first.dataIndex] : undefined;
        if (!pt) {
          return '';
        }
        const dir = pt.value >= 0 ? 'Kenaikan harga produsen' : 'Penurunan harga produsen';
        return `<strong>${pt.period.label}</strong><br/>${params.seriesName}: <strong>${formatGrowthPercent(pt.value)}</strong><br/>${dir}`;
      },
    },
    legend: {
      top: 0,
      textStyle: { color: p.textSecondary, fontSize: 11 },
    },
    grid: {
      top: 36,
      left: params.isMobile ? 46 : 56,
      right: 18,
      bottom: params.includeWatermark ? 40 : 28,
    },
    xAxis: {
      type: 'category',
      data: points.map((pt) => pt.period.label),
      axisLine: { lineStyle: { color: p.axisLine } },
      axisLabel: { color: p.textMuted, fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: '% Implisit',
      nameTextStyle: { color: p.textMuted, fontSize: 11 },
      splitLine: { lineStyle: { color: p.gridLine } },
      axisLabel: {
        color: p.textMuted,
        fontSize: 11,
        formatter: (val: number) => `${formatStatNumber(val, 1)}%`,
      },
    },
    series: [
      {
        name: params.seriesName,
        type: 'bar',
        barMaxWidth: 32,
        label: {
          show: !params.isMobile && points.length <= 12,
          position: 'top',
          fontSize: 10,
          color: p.textSecondary,
          formatter: (d: { value?: unknown }) =>
            typeof d.value === 'number' ? formatGrowthPercent(d.value) : '',
        },
        data: points.map((pt) => ({
          value: pt.value,
          itemStyle: {
            color: pt.value >= 0 ? posColor : negColor,
            borderRadius: pt.value >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4],
          },
        })),
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { type: 'dashed', color: p.axisLine, width: 1.5 },
          label: { formatter: '0%', color: p.textMuted, fontSize: 10 },
          data: [{ yAxis: 0 }],
        },
      },
    ],
    ...(params.includeWatermark
      ? {
          graphic: buildExportWatermarkGraphic(params.sourceLabel ?? 'BPS — SINERGI', params.theme),
        }
      : {}),
  };
}

/** 10. Grafik Area Porsi Distribusi (%) untuk satu wilayah/sektor terpilih (sumbu 0%–100%). */
export function buildEntityShareLineOption(
  points: readonly IndicatorSeriesPoint[],
  params: BaseChartBuildParams & { seriesName: string },
): EChartsCoreOption {
  const p = getChartThemePalette(params.theme);
  const color = OKABE_ITO_PALETTE[1];
  return {
    ...baseAnimation(params.reducedMotion),
    color: [color],
    tooltip: {
      ...baseTooltip(params.theme),
      trigger: 'axis',
      formatter: (raw: unknown) => {
        const list = Array.isArray(raw) ? raw : [raw];
        const first = list[0] as { dataIndex?: number } | undefined;
        const pt = first?.dataIndex !== undefined ? points[first.dataIndex] : undefined;
        if (!pt) {
          return '';
        }
        return `<strong>${pt.period.label}</strong><br/>${params.seriesName}: <strong>${formatStatNumber(pt.value, 2)}%</strong>`;
      },
    },
    legend: { top: 0, textStyle: { color: p.textSecondary, fontSize: 11 } },
    grid: {
      top: 36,
      left: params.isMobile ? 46 : 56,
      right: 18,
      bottom: params.includeWatermark ? 40 : 28,
    },
    xAxis: {
      type: 'category',
      data: points.map((pt) => pt.period.label),
      axisLine: { lineStyle: { color: p.axisLine } },
      axisLabel: { color: p.textMuted, fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: '% Porsi',
      min: 0,
      max: (val: { max: number }) => Math.min(100, Math.ceil((val.max + 5) / 10) * 10),
      nameTextStyle: { color: p.textMuted, fontSize: 11 },
      splitLine: { lineStyle: { color: p.gridLine } },
      axisLabel: {
        color: p.textMuted,
        fontSize: 11,
        formatter: (val: number) => `${formatStatNumber(val, 0)}%`,
      },
    },
    series: [
      {
        name: params.seriesName,
        type: 'line',
        smooth: false,
        symbol: 'circle',
        symbolSize: 7,
        lineStyle: { width: 2.4, color },
        areaStyle: { color: 'rgba(0,114,178,0.14)' },
        data: points.map((pt) => pt.value),
      },
    ],
    ...(params.includeWatermark
      ? {
          graphic: buildExportWatermarkGraphic(params.sourceLabel ?? 'BPS — SINERGI', params.theme),
        }
      : {}),
  };
}

/**
 * 11. Grafik Tren Indikator Multi-Bidang yang menyesuaikan bentuk, warna, dan satuan secara akurat
 * (Nominal/Jumlah -> Batang BPS, Persentase -> Area-Garis %, Indeks -> Garis Ungu Diamond,
 * Rasio -> Garis Jingga/Teal, Laju -> Garis Divergen 0%). Tidak pernah salah memasang prefix Rp.
 */
export function buildMultiDomainIndicatorOption(
  points: readonly IndicatorSeriesPoint[],
  params: BaseChartBuildParams & {
    seriesName: string;
    unit: string;
    indicatorType?:
      'nominal' | 'real' | 'percent' | 'growth' | 'index' | 'ratio' | 'count' | 'multi_pdrb';
  },
): EChartsCoreOption {
  const type = params.indicatorType ?? 'count';
  if (type === 'growth') {
    return buildGrowthLineOption(points, {
      ...params,
      seriesName: params.seriesName,
    });
  }

  const p = getChartThemePalette(params.theme);
  const unitLower = params.unit.toLowerCase();
  const isPercent = type === 'percent' || unitLower.includes('persen') || unitLower === '%';
  const isIndex = type === 'index';
  const isRatio = type === 'ratio';
  const isBar = type === 'nominal' || type === 'real' || type === 'count' || type === 'multi_pdrb';

  const primaryColor = isPercent
    ? OKABE_ITO_PALETTE[1]
    : isIndex
      ? params.theme === 'dark'
        ? '#C084FC'
        : '#7C3AED'
      : isRatio
        ? params.theme === 'dark'
          ? '#FB923C'
          : '#C2410C'
        : type === 'real'
          ? params.theme === 'dark'
            ? '#34D399'
            : '#009E73'
          : p.primary;

  const areaFill = isPercent
    ? 'rgba(0,114,178,0.14)'
    : isIndex
      ? params.theme === 'dark'
        ? 'rgba(192,132,252,0.16)'
        : 'rgba(124,58,237,0.12)'
      : 'rgba(194,65,12,0.12)';

  const values = points.map((pt) => pt.value);
  const minVal = values.length > 0 ? Math.min(...values) : 0;
  const maxVal = values.length > 0 ? Math.max(...values) : 100;

  // Garis basis 100 hanya tampil untuk indeks yang memang berskala basis 100 (mis. IKK, IPG)
  const showIndex100Line =
    isIndex &&
    unitLower.includes('indeks') &&
    !unitLower.includes('tahun') &&
    maxVal >= 50 &&
    minVal >= 40 &&
    maxVal <= 200;

  const formatValText = (v: number) => {
    if (isPercent) {
      return `${formatStatNumber(v, 2)}%`;
    }
    if (unitLower.includes('rp/kapita')) {
      return `Rp ${formatStatNumber(v, 0)} ${params.unit}`;
    }
    return `${formatStatNumber(v, Math.abs(v) >= 1000 ? 0 : 2)} ${params.unit}`;
  };

  const formatYAxis = (v: number) => {
    if (isPercent) {
      return `${formatStatNumber(v, maxVal <= 15 ? 1 : 0)}%`;
    }
    if (Math.abs(v) >= 1_000_000) {
      return `${formatStatNumber(v / 1_000_000, 1)} jt`;
    }
    if (Math.abs(v) >= 1_000) {
      return `${formatStatNumber(v / 1_000, 1)} rb`;
    }
    return formatStatNumber(v, maxVal <= 10 ? 1 : 0);
  };

  return {
    ...baseAnimation(params.reducedMotion),
    color: [primaryColor],
    tooltip: {
      ...baseTooltip(params.theme),
      trigger: 'axis',
      axisPointer: { type: isBar ? 'shadow' : 'line' },
      formatter: (raw: unknown) => {
        const list = Array.isArray(raw) ? raw : [raw];
        const first = list[0] as { dataIndex?: number } | undefined;
        const pt = first?.dataIndex !== undefined ? points[first.dataIndex] : undefined;
        if (!pt) {
          return '';
        }
        const deltaStr =
          pt.deltaFromPrev !== null
            ? `<br/>Perubahan vs periode sebelumnya: <strong>${
                isPercent
                  ? `${pt.deltaFromPrev >= 0 ? '+' : ''}${formatStatNumber(pt.deltaFromPrev, 2)} poin`
                  : formatGrowthPercent(pt.deltaFromPrev)
              }</strong>`
            : '';
        return `<strong>${pt.period.label}</strong><br/>${params.seriesName}: <strong>${formatValText(pt.value)}</strong>${deltaStr}`;
      },
    },
    legend: {
      top: 0,
      textStyle: { color: p.textSecondary, fontSize: 11 },
    },
    grid: {
      top: 36,
      left: params.isMobile ? 48 : 64,
      right: 18,
      bottom: params.includeWatermark ? 40 : 28,
    },
    xAxis: {
      type: 'category',
      data: points.map((pt) => pt.period.label),
      axisLine: { lineStyle: { color: p.axisLine } },
      axisLabel: { color: p.textMuted, fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: params.unit,
      scale: !isBar && !isPercent,
      min: isPercent ? 0 : undefined,
      max:
        isPercent && maxVal <= 100
          ? (val: { max: number }) => Math.min(100, Math.ceil((val.max + 4) / 5) * 5)
          : undefined,
      nameTextStyle: { color: p.textMuted, fontSize: 11 },
      splitLine: { lineStyle: { color: p.gridLine } },
      axisLabel: {
        color: p.textMuted,
        fontSize: 11,
        formatter: formatYAxis,
      },
    },
    series: [
      isBar
        ? {
            name: params.seriesName,
            type: 'bar',
            barMaxWidth: 34,
            itemStyle: {
              color: primaryColor,
              borderRadius: [4, 4, 0, 0],
            },
            data: points.map((pt) => pt.value),
          }
        : {
            name: params.seriesName,
            type: 'line',
            smooth: isIndex,
            symbol: isIndex ? 'diamond' : 'circle',
            symbolSize: isIndex ? 8 : 7,
            lineStyle: { width: 2.4, color: primaryColor },
            itemStyle: { color: primaryColor },
            areaStyle: { color: areaFill },
            data: points.map((pt) => pt.value),
            ...(showIndex100Line
              ? {
                  markLine: {
                    silent: true,
                    symbol: 'none',
                    lineStyle: { type: 'dashed', color: p.axisLine, width: 1.4 },
                    label: { formatter: 'Basis 100', color: p.textMuted, fontSize: 10 },
                    data: [{ yAxis: 100 }],
                  },
                }
              : {}),
          },
    ],
    ...(params.includeWatermark
      ? {
          graphic: buildExportWatermarkGraphic(params.sourceLabel ?? 'BPS — SINERGI', params.theme),
        }
      : {}),
  };
}
