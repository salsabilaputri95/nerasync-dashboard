'use client';

import { useMemo } from 'react';

import { useTheme } from '@/components/theme/ThemeProvider';
import type { ComboPoint } from '@/lib/query/selectors';
import { buildComboBarLineOption } from './chart-options';
import { ChartWrapper } from './ChartWrapper';
import { useChartRuntimePrefs } from './useChartRuntimePrefs';

export interface ComboBarLineChartProps {
  title: string;
  description?: string;
  points: readonly ComboPoint[];
  valueLabel?: string;
  growthLabel?: string;
  unit?: string;
  exportFilename?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function ComboBarLineChart({
  title,
  description,
  points,
  valueLabel = 'Nilai PDRB',
  growthLabel = 'Pertumbuhan YoY (%)',
  unit = 'Miliar Rp',
  exportFilename = 'sinergi-combo-pdrb',
  loading = false,
  error = null,
  onRetry,
}: ComboBarLineChartProps) {
  const { theme } = useTheme();
  const { reducedMotion, isMobile } = useChartRuntimePrefs();

  const option = useMemo(() => {
    if (points.length === 0) {
      return null;
    }
    return buildComboBarLineOption(points, {
      theme,
      reducedMotion,
      isMobile,
      valueLabel,
      growthLabel,
      unit,
    });
  }, [points, theme, reducedMotion, isMobile, valueLabel, growthLabel, unit]);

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
