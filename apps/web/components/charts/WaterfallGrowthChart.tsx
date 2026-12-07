'use client';

import { useMemo } from 'react';

import { useTheme } from '@/components/theme/ThemeProvider';
import type { WaterfallDatum } from '@/lib/query/selectors';
import { buildWaterfallOption } from './chart-options';
import { ChartWrapper } from './ChartWrapper';
import { useChartRuntimePrefs } from './useChartRuntimePrefs';

export interface WaterfallGrowthChartProps {
  title: string;
  description?: string;
  items: readonly WaterfallDatum[];
  highlightedCode?: string | null;
  onHighlightCode?: (code: string | null) => void;
  exportFilename?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function WaterfallGrowthChart({
  title,
  description,
  items,
  highlightedCode = null,
  onHighlightCode,
  exportFilename = 'sinergi-waterfall-sumber-pertumbuhan',
  loading = false,
  error = null,
  onRetry,
}: WaterfallGrowthChartProps) {
  const { theme } = useTheme();
  const { reducedMotion, isMobile } = useChartRuntimePrefs();

  const option = useMemo(() => {
    if (items.length === 0) {
      return null;
    }
    return buildWaterfallOption(items, {
      theme,
      reducedMotion,
      isMobile,
      highlightedCode,
    });
  }, [items, theme, reducedMotion, isMobile, highlightedCode]);

  return (
    <ChartWrapper
      title={title}
      {...(description ? { description } : {})}
      exportFilename={exportFilename}
      option={option}
      loading={loading}
      error={error}
      {...(onRetry ? { onRetry } : {})}
      {...(onHighlightCode ? { onHighlightCode } : {})}
    />
  );
}
