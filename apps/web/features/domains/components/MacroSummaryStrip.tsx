'use client';

import { Check, Copy } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import type { DatasetSummary } from '@/lib/api/client';
import { formatIndicatorHeadline } from '@/lib/content/domains';
import { formatGrowthPercent, formatStatNumber } from '@/lib/format/number';
import { MiniSparklineSvg } from './IndicatorSparklineCard';

export interface MacroSummaryStripProps {
  items: readonly DatasetSummary[];
  title?: string;
}

/**
 * Pita ringkasan indikator makro terbaru + mini sparkline + tombol Salin Ringkasan
 * (terinspirasi summary strip DINAMO BPS Klungkung dengan palet resmi BPS SINERGI).
 */
export function MacroSummaryStrip({
  items,
  title = 'Sorotan Angka Terbaru Sulawesi Selatan',
}: MacroSummaryStripProps) {
  const [copied, setCopied] = useState(false);

  if (items.length === 0) {
    return null;
  }

  const handleCopySummary = async () => {
    const lines = items.map((ds) => {
      const spark = ds.sparkline_summary;
      const val = formatIndicatorHeadline(spark?.latest_value, ds.indicator_type, ds.unit);
      const yr = spark?.latest_year ? ` (${spark.latest_year})` : '';
      return `- ${ds.title}${yr}: ${val} ${ds.unit}`;
    });
    const text = `Ringkasan Indikator Makro SINERGI (Sumber: BPS Provinsi Sulawesi Selatan):\n${lines.join('\n')}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Abaikan bila izin clipboard tidak tersedia.
    }
  };

  return (
    <section
      aria-label="Ringkasan cepat indikator makro"
      className="bg-primary-subtle/60 rounded-lg border border-border p-4 dark:bg-surface-alt"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
            Ringkasan Eksekutif Lintas Bidang
          </p>
          <h2 className="text-base font-bold text-text-primary">{title}</h2>
        </div>
        <Button variant="outline" size="sm" onClick={() => void handleCopySummary()}>
          {copied ? (
            <Check className="h-3.5 w-3.5 text-[var(--ui-status-success)]" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {copied ? 'Ringkasan Tersalin' : 'Salin Ringkasan'}
        </Button>
      </div>

      <div
        className={`grid gap-3 sm:grid-cols-2 ${
          items.length > 4 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
        }`}
      >
        {items.slice(0, 6).map((ds) => {
          const spark = ds.sparkline_summary;
          const series = Array.isArray(spark?.series) ? spark.series : [];
          const val = formatIndicatorHeadline(spark?.latest_value, ds.indicator_type, ds.unit);
          const deltaRaw = spark?.delta;
          const deltaPct = spark?.delta_percent;

          let changeStr: string | null = null;
          let up = true;
          if (ds.indicator_type === 'percent' && typeof deltaRaw === 'number') {
            up = deltaRaw >= 0;
            changeStr = `${up ? '▲ +' : '▼ '}${formatStatNumber(deltaRaw, 2)} poin`;
          } else if (typeof deltaPct === 'number' && Number.isFinite(deltaPct)) {
            up = deltaPct >= 0;
            changeStr = `${up ? '▲ ' : '▼ '}${formatGrowthPercent(deltaPct)}`;
          }

          return (
            <Link
              key={ds.slug}
              href={`/data/${ds.slug}`}
              className="group flex flex-col justify-between rounded-md border border-border bg-surface p-3.5 transition-colors hover:border-primary"
            >
              <p className="line-clamp-2 text-xs font-semibold text-text-secondary group-hover:text-primary">
                {ds.title}
              </p>
              <div className="mt-2 flex items-end justify-between gap-2">
                <div>
                  <p className="text-lg font-bold tabular-nums text-text-primary">{val}</p>
                  <p className="text-[11px] tabular-nums text-text-muted">
                    {ds.unit} {spark?.latest_year ? `· ${spark.latest_year}` : ''}
                  </p>
                  {changeStr && (
                    <p
                      className={`mt-0.5 text-[11px] font-semibold tabular-nums ${
                        up ? 'text-[var(--ui-status-success)]' : 'text-[var(--ui-status-error)]'
                      }`}
                    >
                      {changeStr}
                    </p>
                  )}
                </div>
                {series.length >= 2 && <MiniSparklineSvg points={series} label={ds.title} />}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
