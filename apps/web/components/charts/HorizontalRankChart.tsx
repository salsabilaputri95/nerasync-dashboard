'use client';

import { useMemo } from 'react';

import { useTheme } from '@/components/theme/ThemeProvider';
import type { HorizontalRankDatum } from '@/lib/query/selectors';
import { buildHorizontalRankOption } from './chart-options';
import { ChartWrapper } from './ChartWrapper';
import { useChartRuntimePrefs } from './useChartRuntimePrefs';

export interface HorizontalRankChartProps {
  title: string;
  description?: string;
  items: readonly HorizontalRankDatum[];
  unitLabel?: string;
  isPercent?: boolean;
  highlightedCode?: string | null;
  onHighlightCode?: (code: string | null) => void;
  exportFilename?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function HorizontalRankChart({
  title,
  description,
  items,
  unitLabel = 'Miliar Rp',
  isPercent = false,
  highlightedCode = null,
  onHighlightCode,
  exportFilename = 'sinergi-peringkat-sektor',
  loading = false,
  error = null,
  onRetry,
}: HorizontalRankChartProps) {
  const { theme } = useTheme();
  const { reducedMotion, isMobile } = useChartRuntimePrefs();

  const option = useMemo(() => {
    if (items.length === 0) {
      return null;
    }
    return buildHorizontalRankOption(items, {
      theme,
      reducedMotion,
      isMobile,
      unitLabel,
      isPercent,
      highlightedCode,
    });
  }, [items, theme, reducedMotion, isMobile, unitLabel, isPercent, highlightedCode]);

  return (
    <ChartWrapper
      title={title}
      {...(description ? { description } : {})}
      exportFilename={exportFilename}
      option={option}
      heightClassName="h-[360px] md:h-[420px]"
      loading={loading}
      error={error}
      {...(onRetry ? { onRetry } : {})}
      {...(onHighlightCode ? { onHighlightCode } : {})}
    />
  );
}
