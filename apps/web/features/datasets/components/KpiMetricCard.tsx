'use client';

import { Info } from 'lucide-react';

import { Badge, FigureStatusBadge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SkeletonCard } from '@/components/ui/state-panels';
import { formatGrowthPercent, type FigureStatusValue } from '@/lib/format/number';
import { cn } from '@/lib/utils/cn';

export interface KpiMetricCardProps {
  label: string;
  valueDisplay: string;
  unit?: string;
  periodLabel?: string;
  growthValue?: number | null;
  figureStatus?: FigureStatusValue | string;
  glossaryTitle?: string;
  glossarySummary?: string;
  loading?: boolean;
}

export function KpiMetricCard({
  label,
  valueDisplay,
  unit,
  periodLabel,
  growthValue,
  figureStatus,
  glossaryTitle,
  glossarySummary,
  loading = false,
}: KpiMetricCardProps) {
  if (loading) {
    return <SkeletonCard className="min-h-[124px] md:min-h-[144px]" />;
  }

  const growthVariant =
    typeof growthValue === 'number'
      ? growthValue > 0
        ? 'success'
        : growthValue < 0
          ? 'error'
          : 'neutral'
      : 'neutral';

  return (
    <Card className="flex min-h-[124px] flex-col justify-between p-4 md:min-h-[144px] md:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
          {label}
        </p>
        {glossarySummary && (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={`Penjelasan istilah ${glossaryTitle ?? label}`}
                className="-mr-2 -mt-2 inline-flex h-11 w-11 items-center justify-center rounded-md text-text-muted hover:bg-surface-alt hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
              >
                <Info className="h-4 w-4" aria-hidden="true" />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end">
              <p className="font-semibold text-text-primary">{glossaryTitle ?? label}</p>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">{glossarySummary}</p>
            </PopoverContent>
          </Popover>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-baseline gap-2">
        <span
          className={cn(
            'text-2xl font-bold tabular-nums tracking-tight text-text-primary md:text-[30px]',
          )}
        >
          {valueDisplay}
        </span>
        <FigureStatusBadge status={figureStatus} />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
        <span>{[unit, periodLabel].filter(Boolean).join(' · ')}</span>
        {growthValue !== undefined && growthValue !== null && (
          <Badge variant={growthVariant}>{formatGrowthPercent(growthValue)}</Badge>
        )}
      </div>
    </Card>
  );
}
