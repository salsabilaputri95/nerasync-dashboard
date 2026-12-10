'use client';

import { Search, X } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { usePublicDatasetsQuery } from '@/features/datasets/hooks/useDatasetQuery';
import {
  DOMAIN_CATEGORIES,
  formatIndicatorHeadline,
  getDomainCategory,
} from '@/lib/content/domains';

export interface GlobalIndicatorSearchProps {
  placeholder?: string;
  compact?: boolean;
}

/**
 * Pencarian global instan (autocomplete) terinspirasi DINAMO BPS Klungkung:
 * langsung mencari di seluruh 120+ indikator multi-bidang & 6 kategori tematik.
 */
export function GlobalIndicatorSearch({
  placeholder = 'Cari indikator (PDRB, TPT, Miskin, UHH, IPG, APS)...',
  compact = false,
}: GlobalIndicatorSearchProps) {
  const { data: datasets = [] } = usePublicDatasetsQuery();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const qLower = query.trim().toLowerCase();

  const matches = useMemo(() => {
    if (!qLower) {
      return { categories: [], indicators: [] };
    }
    const categories = DOMAIN_CATEGORIES.filter(
      (c) =>
        c.label.toLowerCase().includes(qLower) ||
        c.description.toLowerCase().includes(qLower) ||
        c.sourceTabs.some((t) => t.toLowerCase().includes(qLower)),
    ).slice(0, 3);

    const indicators = datasets
      .filter(
        (d) =>
          d.title.toLowerCase().includes(qLower) ||
          d.slug.toLowerCase().includes(qLower) ||
          (d.source_tab ?? '').toLowerCase().includes(qLower) ||
          (d.plain_summary ?? '').toLowerCase().includes(qLower),
      )
      .slice(0, 8);

    return { categories, indicators };
  }, [datasets, qLower]);

  const hasResults = matches.categories.length > 0 || matches.indicators.length > 0;

  return (
    <div className={compact ? 'relative w-full max-w-[260px]' : 'relative w-full'}>
      <label htmlFor={compact ? 'header-global-search' : 'hero-global-search'} className="sr-only">
        Cari indikator statistik SINERGI
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
          aria-hidden="true"
        />
        <input
          id={compact ? 'header-global-search' : 'hero-global-search'}
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          className={
            compact
              ? 'h-10 w-full rounded-md border border-border-strong bg-surface pl-9 pr-8 text-xs text-text-primary placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-[var(--ui-focus-ring)]'
              : 'h-12 w-full rounded-lg border border-border-strong bg-surface pl-10 pr-10 text-sm text-text-primary shadow-sm placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-[var(--ui-focus-ring)]'
          }
        />
        {query && (
          <button
            type="button"
            aria-label="Bersihkan pencarian"
            onClick={() => {
              setQuery('');
              setOpen(false);
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-text-muted hover:bg-surface-alt hover:text-text-primary"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {open && qLower.length > 0 && (
        <div
          role="region"
          aria-label="Hasil pencarian cepat"
          className="absolute inset-x-0 top-full z-50 mt-1.5 max-h-[420px] overflow-y-auto rounded-lg border border-border bg-surface p-2 shadow-lg"
        >
          {!hasResults ? (
            <p className="px-3 py-4 text-center text-xs text-text-muted">
              Tidak ada indikator yang cocok dengan &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <div className="space-y-2">
              {matches.categories.length > 0 && (
                <div>
                  <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                    Bidang Tematik
                  </p>
                  {matches.categories.map((c) => (
                    <Link
                      key={c.slug}
                      href={`/bidang/${c.slug}`}
                      onClick={() => setOpen(false)}
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs hover:bg-surface-alt"
                    >
                      <span className="font-semibold text-text-primary">{c.label}</span>
                      <Badge variant="info">Bidang</Badge>
                    </Link>
                  ))}
                </div>
              )}

              {matches.indicators.length > 0 && (
                <div>
                  <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                    Indikator Tersedia ({matches.indicators.length})
                  </p>
                  {matches.indicators.map((ds) => {
                    const cat = ds.category ? getDomainCategory(ds.category) : undefined;
                    const val = formatIndicatorHeadline(
                      ds.sparkline_summary?.latest_value,
                      ds.indicator_type,
                      ds.unit,
                    );
                    return (
                      <Link
                        key={ds.slug}
                        href={`/data/${ds.slug}`}
                        onClick={() => setOpen(false)}
                        className="flex items-center justify-between gap-2 rounded-md px-2.5 py-2 hover:bg-surface-alt"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-text-primary">
                            {ds.title}
                          </p>
                          <p className="text-[11px] text-text-muted">
                            {cat?.shortLabel ?? ds.source_tab} · {ds.release_period ?? '-'}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-bold tabular-nums text-primary">
                          {val}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
