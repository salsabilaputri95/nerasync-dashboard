'use client';

import type { ECharts, EChartsCoreOption } from 'echarts/core';
import { Download } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { useTheme } from '@/components/theme/ThemeProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyStatePanel, ErrorStatePanel, SkeletonCard } from '@/components/ui/state-panels';
import {
  buildExportWatermarkGraphic,
  ensureEChartsRegistered,
  getChartThemePalette,
} from './echarts-setup';

export interface ChartWrapperProps {
  title: string;
  description?: string;
  exportFilename: string;
  sourceLabel?: string;
  option: EChartsCoreOption | null;
  heightClassName?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyMessage?: string;
  headerExtra?: ReactNode;
  onItemClick?: (code: string) => void;
  onHighlightCode?: (code: string | null) => void;
}

function triggerDownload(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  link.click();
}

export function ChartWrapper({
  title,
  description,
  exportFilename,
  sourceLabel = 'Sumber: BPS — SINERGI',
  option,
  heightClassName = 'h-[320px] md:h-[360px]',
  loading = false,
  error = null,
  onRetry,
  emptyMessage = 'Belum ada data observasi untuk grafik ini.',
  headerExtra,
  onItemClick,
  onHighlightCode,
}: ChartWrapperProps) {
  const { theme } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<ECharts | null>(null);
  const [exporting, setExporting] = useState<'png' | 'svg' | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !option || loading || error) {
      return;
    }

    const echarts = ensureEChartsRegistered();
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    instanceRef.current = chart;
    chart.setOption(option, true);

    chart.on('click', (eventParams: unknown) => {
      const code = (eventParams as { data?: { code?: string } })?.data?.code;
      if (code && onItemClick) {
        onItemClick(code);
      }
    });

    chart.on('mouseover', (eventParams: unknown) => {
      const code = (eventParams as { data?: { code?: string } })?.data?.code;
      if (code && onHighlightCode) {
        onHighlightCode(code);
      }
    });

    chart.on('mouseout', () => {
      if (onHighlightCode) {
        onHighlightCode(null);
      }
    });

    const observer = new ResizeObserver(() => {
      chart.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.dispose();
      instanceRef.current = null;
    };
  }, [option, loading, error, onItemClick, onHighlightCode]);

  const handleExport = useCallback(
    (format: 'png' | 'svg') => {
      if (!option || !containerRef.current) {
        return;
      }
      setExporting(format);
      try {
        const echarts = ensureEChartsRegistered();
        const palette = getChartThemePalette(theme);
        const width = Math.max(containerRef.current.clientWidth, 640);
        const height = Math.max(containerRef.current.clientHeight, 360);

        const offscreen = document.createElement('div');
        offscreen.style.width = `${width}px`;
        offscreen.style.height = `${height}px`;
        offscreen.style.position = 'fixed';
        offscreen.style.left = '-99999px';
        document.body.appendChild(offscreen);

        try {
          const tempChart = echarts.init(offscreen, undefined, {
            renderer: format === 'svg' ? 'svg' : 'canvas',
            width,
            height,
          });
          tempChart.setOption({
            ...option,
            animation: false,
            backgroundColor: palette.background,
            graphic: buildExportWatermarkGraphic(sourceLabel, theme),
          });
          const dataUrl = tempChart.getDataURL({
            type: format,
            pixelRatio: format === 'png' ? 2 : 1,
            backgroundColor: palette.background,
          });
          tempChart.dispose();
          triggerDownload(dataUrl, `${exportFilename}.${format}`);
        } finally {
          document.body.removeChild(offscreen);
        }
      } finally {
        setExporting(null);
      }
    },
    [option, theme, sourceLabel, exportFilename],
  );

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
          {headerExtra && <div className="mt-2">{headerExtra}</div>}
        </div>
        {option && !loading && !error && (
          <div className="no-print flex shrink-0 items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              loading={exporting === 'png'}
              onClick={() => handleExport('png')}
              aria-label={`Unduh grafik ${title} sebagai PNG`}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              PNG
            </Button>
            <Button
              variant="outline"
              size="sm"
              loading={exporting === 'svg'}
              onClick={() => handleExport('svg')}
              aria-label={`Unduh grafik ${title} sebagai SVG`}
            >
              SVG
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <SkeletonCard className={heightClassName} />
        ) : error ? (
          <ErrorStatePanel description={error} {...(onRetry ? { onRetry } : {})} />
        ) : !option ? (
          <EmptyStatePanel description={emptyMessage} />
        ) : (
          <figure>
            <div
              ref={containerRef}
              className={`w-full ${heightClassName}`}
              role="img"
              aria-label={title}
            />
            <figcaption className="mt-2 flex items-center justify-between text-xs text-text-muted">
              <span>{sourceLabel}</span>
            </figcaption>
          </figure>
        )}
      </CardContent>
    </Card>
  );
}
