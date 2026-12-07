import type { EChartsCoreOption } from 'echarts/core';

import type { ThemeMode } from '@/components/theme/ThemeProvider';
import { formatCompactIdr, formatGrowthPercent, formatStatNumber } from '@/lib/format/number';
import type {
  ComboPoint,
  HorizontalRankDatum,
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
    highlightedCode?: string | null;
  },
): EChartsCoreOption {
  const p = getChartThemePalette(params.theme);
  const reversed = [...items].reverse();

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
        return params.isPercent
          ? formatGrowthPercent(val)
          : `${formatStatNumber(val)} ${params.unitLabel}`;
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
        formatter: (val: number) =>
          params.isPercent ? `${formatStatNumber(val, 1)}%` : formatCompactIdr(val),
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
