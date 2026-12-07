'use client';

import { useMemo } from 'react';

import { useTheme } from '@/components/theme/ThemeProvider';
import type { StackedShareResult } from '@/lib/query/selectors';
import { buildStackedShareOption } from './chart-options';
import { ChartWrapper } from './ChartWrapper';
import { useChartRuntimePrefs } from './useChartRuntimePrefs';

export interface StackedShareChartProps {
  title: string;
  description?: string;
  data: StackedShareResult;
  exportFilename?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function StackedShareChart({
  title,
  description,
  data,
  exportFilename = 'sinergi-stacked-distribusi',
  loading = false,
  error = null,
  onRetry,
}: StackedShareChartProps) {
  const { theme } = useTheme();
  const { reducedMotion, isMobile } = useChartRuntimePrefs();

  const option = useMemo(() => {
    if (data.periods.length === 0 || data.series.length === 0) {
      return null;
    }
    return buildStackedShareOption(data, {
      theme,
      reducedMotion,
      isMobile,
    });
  }, [data, theme, reducedMotion, isMobile]);

  return (
    <ChartWrapper
      title={title}
      {...(description ? { description } : {})}
      exportFilename={exportFilename}
      option={option}
      loading={loading}
      error={error}
      {...(onRetry ? { onRetry } : {})}
    />
  );
}
