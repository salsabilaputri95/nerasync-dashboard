'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { DatasetSummary, SparklinePoint } from '@/lib/api/client';
import {
  formatIndicatorHeadline,
  getDomainCategory,
  getIndicatorTypeMeta,
} from '@/lib/content/domains';
import { formatGrowthPercent, formatStatNumber } from '@/lib/format/number';

/** Mini grafik garis SVG murni ringan untuk kartu katalog (0 overhead canvas/WebGL). */
export function MiniSparklineSvg({
  points,
  strokeColor = 'var(--ui-primary)',
  label,
}: {
  points: readonly SparklinePoint[];
  strokeColor?: string;
  label: string;
}) {
  if (points.length < 2) {
    return null;
  }
  const width = 128;
  const height = 34;
  const padX = 4;
  const padY = 4;
  const vals = points.map((p) => p.value);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = maxV - minV || 1;

  const coords = points.map((pt, i) => {
    const x = padX + (i / (points.length - 1)) * (width - padX * 2);
    const y = height - padY - ((pt.value - minV) / span) * (height - padY * 2);
    return { x, y };
  });

  const pathD = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(' ');
  const last = coords[coords.length - 1];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-9 w-32 shrink-0 overflow-visible"
      role="img"
      aria-label={`Tren ${label}`}
    >
      <path
        d={pathD}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {last && <circle cx={last.x} cy={last.y} r="3.2" fill={strokeColor} />}
    </svg>
  );
}

export interface IndicatorSparklineCardProps {
  dataset: DatasetSummary;
  showCategoryBadge?: boolean;
}

export function IndicatorSparklineCard({
  dataset,
  showCategoryBadge = false,
}: IndicatorSparklineCardProps) {
  const typeMeta = getIndicatorTypeMeta(dataset.indicator_type);
  const domainMeta = dataset.category ? getDomainCategory(dataset.category) : undefined;
  const spark = dataset.sparkline_summary;
  const series = Array.isArray(spark?.series) ? spark.series : [];
  const headline = formatIndicatorHeadline(
    spark?.latest_value,
    dataset.indicator_type,
    dataset.unit,
  );
  const deltaPct = spark?.delta_percent;
  const deltaRaw = spark?.delta;

  let deltaText: string | null = null;
  let isPositive = true;
  if (dataset.indicator_type === 'percent' && typeof deltaRaw === 'number') {
    isPositive = deltaRaw >= 0;
    deltaText = `${isPositive ? '▲ +' : '▼ '}${formatStatNumber(deltaRaw, 2)} poin`;
  } else if (typeof deltaPct === 'number' && Number.isFinite(deltaPct)) {
    isPositive = deltaPct >= 0;
    deltaText = `${isPositive ? '▲ ' : '▼ '}${formatGrowthPercent(deltaPct)}`;
  }

  return (
    <Link
      href={`/data/${dataset.slug}`}
      className="group block h-full rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)] focus-visible:ring-offset-2"
    >
      <Card className="flex h-full flex-col justify-between transition-all duration-[var(--ui-dur-fast)] group-hover:border-primary group-hover:shadow-md">
        <CardHeader className="pb-2">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <Badge variant={typeMeta.badgeVariant}>{typeMeta.badgeLabel}</Badge>
            {showCategoryBadge && domainMeta && (
              <Badge variant="neutral">{domainMeta.shortLabel}</Badge>
            )}
            {dataset.release_period && <Badge variant="neutral">{dataset.release_period}</Badge>}
          </div>
          <CardTitle className="line-clamp-2 text-[15px] leading-snug group-hover:text-primary">
            {dataset.title}
          </CardTitle>
        </CardHeader>

        <CardContent className="flex flex-1 flex-col justify-between gap-3 pt-1">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xl font-bold tabular-nums tracking-tight text-text-primary">
                {headline}
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-text-muted">
                {dataset.unit}
                {spark?.latest_year ? ` · ${spark.latest_year}` : ''}
              </p>
              {deltaText && (
                <p
                  className={`mt-1 text-[11px] font-semibold tabular-nums ${
                    isPositive ? 'text-[var(--ui-status-success)]' : 'text-[var(--ui-status-error)]'
                  }`}
                >
                  {deltaText} vs thn lalu
                </p>
              )}
            </div>

            {series.length >= 2 && (
              <MiniSparklineSvg
                points={series}
                label={dataset.title}
                strokeColor={
                  dataset.indicator_type === 'percent'
                    ? 'var(--ui-secondary)'
                    : dataset.indicator_type === 'index'
                      ? '#7C3AED'
                      : 'var(--ui-primary)'
                }
              />
            )}
          </div>

          {dataset.plain_summary && (
            <p className="line-clamp-2 text-xs leading-relaxed text-text-secondary">
              {dataset.plain_summary}
            </p>
          )}

          <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs">
            <span className="tabular-nums text-text-muted">
              {spark?.year_count ? `${spark.year_count} periode` : 'Multi-periode'}
              {spark?.entity_count ? ` · ${spark.entity_count} wilayah` : ''}
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-primary">
              Buka Grafik
              <ArrowRight
                className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </span>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
