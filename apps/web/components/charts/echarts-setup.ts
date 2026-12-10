import { BarChart, LineChart, TreemapChart } from 'echarts/charts';
import {
  GraphicComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer, SVGRenderer } from 'echarts/renderers';

import type { ThemeMode } from '@/components/theme/ThemeProvider';

/**
 * Palet 8 warna kategorikal Okabe-Ito aman buta warna (DESIGN_SYSTEM.md §2.4).
 */
export const OKABE_ITO_PALETTE = [
  '#004A8F',
  '#0072B2',
  '#009E73',
  '#E69F00',
  '#D55E00',
  '#56B4E9',
  '#CC79A7',
  '#64748B',
] as const;

export interface ChartThemePalette {
  background: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  gridLine: string;
  axisLine: string;
  tooltipBg: string;
  tooltipBorder: string;
  primary: string;
  secondary: string;
  accent: string;
  positive: string;
  negative: string;
  totalBar: string;
}

export const SINERGI_LIGHT_THEME: ChartThemePalette = {
  background: '#FFFFFF',
  textPrimary: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  gridLine: '#E2E8F0',
  axisLine: '#94A3B8',
  tooltipBg: '#FFFFFF',
  tooltipBorder: '#CBD5E1',
  primary: '#004A8F',
  secondary: '#15803D',
  accent: '#C2410C',
  positive: '#046C4E',
  negative: '#C81E1E',
  totalBar: '#004A8F',
};

export const SINERGI_DARK_THEME: ChartThemePalette = {
  background: '#111827',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  gridLine: '#1E293B',
  axisLine: '#475569',
  tooltipBg: '#0F172A',
  tooltipBorder: '#334155',
  primary: '#60A5FA',
  secondary: '#34D399',
  accent: '#FB923C',
  positive: '#34D399',
  negative: '#F87171',
  totalBar: '#60A5FA',
};

export function getChartThemePalette(mode: ThemeMode): ChartThemePalette {
  return mode === 'dark' ? SINERGI_DARK_THEME : SINERGI_LIGHT_THEME;
}

let registered = false;

/** Mendaftarkan hanya modul ECharts yang dipakai (tree-shaking <= 200 KB gzip). */
export function ensureEChartsRegistered(): typeof echarts {
  if (!registered) {
    echarts.use([
      BarChart,
      LineChart,
      TreemapChart,
      GridComponent,
      TooltipComponent,
      LegendComponent,
      MarkLineComponent,
      TitleComponent,
      GraphicComponent,
      CanvasRenderer,
      SVGRenderer,
    ]);
    registered = true;
  }
  return echarts;
}

/** Label watermark resmi "Sumber: BPS" pada setiap ekspor gambar PNG 2x & SVG. */
export function buildExportWatermarkGraphic(sourceLabel: string, mode: ThemeMode) {
  const palette = getChartThemePalette(mode);
  return [
    {
      type: 'text',
      right: 14,
      bottom: 6,
      z: 100,
      silent: true,
      style: {
        text: sourceLabel.includes('BPS') ? sourceLabel : `Sumber: BPS — ${sourceLabel}`,
        fill: palette.textMuted,
        font: '500 11px Inter, system-ui, sans-serif',
      },
    },
  ];
}
