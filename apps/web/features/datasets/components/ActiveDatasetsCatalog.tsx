'use client';

import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { EmptyStatePanel, ErrorStatePanel, SkeletonCard } from '@/components/ui/state-panels';
import { usePublicDatasetsQuery } from '@/features/datasets/hooks/useDatasetQuery';
import { IndicatorSparklineCard } from '@/features/domains/components/IndicatorSparklineCard';
import { DOMAIN_CATEGORIES, type DomainCategorySlug } from '@/lib/content/domains';

export interface ActiveDatasetsCatalogProps {
  variant: 'home' | 'catalog';
}

/**
 * Daftar kartu indikator publik aktif dari Edge API /api/v1/public/datasets,
 * dilengkapi pencarian instan dan filter 6 bidang tematik untuk 112+ indikator.
 */
export function ActiveDatasetsCatalog({ variant }: ActiveDatasetsCatalogProps) {
  const { data: datasets, isLoading, isError, refetch } = usePublicDatasetsQuery();
  const [selectedCategory, setSelectedCategory] = useState<'all' | DomainCategorySlug>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const list = datasets ?? [];
    const q = query.trim().toLowerCase();
    return list.filter((ds) => {
      if (selectedCategory !== 'all' && ds.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        ds.title.toLowerCase().includes(q) ||
        ds.slug.toLowerCase().includes(q) ||
        (ds.source_tab ?? '').toLowerCase().includes(q) ||
        (ds.plain_summary ?? '').toLowerCase().includes(q)
      );
    });
  }, [datasets, selectedCategory, query]);

  if (isLoading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" aria-busy="true">
        <SkeletonCard className="h-44" />
        <SkeletonCard className="h-44" />
        <SkeletonCard className="h-44" />
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorStatePanel
        title="Gagal memuat daftar dataset publik"
        description="Koneksi ke layanan data publik sedang mengalami gangguan sementara. Silakan coba muat ulang."
        onRetry={() => void refetch()}
      />
    );
  }

  if (!datasets || datasets.length === 0) {
    return variant === 'home' ? (
      <EmptyStatePanel
        title="Belum ada dataset publik yang ditayangkan"
        description="Infrastruktur portal publik telah aktif dan siap menerima publikasi perdana dari Tim Neraca melalui menu SINERGI di Google Sheets. Sistem tidak pernah menampilkan angka simulasi palsu."
      />
    ) : (
      <EmptyStatePanel
        title="Katalog dataset publik masih kosong"
        description="Belum ada versi dataset berstatus Published di basis data publik. Dataset akan tampil otomatis segera setelah Tim Neraca memublikasikan rilis dari Google Sheets."
      />
    );
  }

  const countsByCategory = new Map<string, number>();
  for (const ds of datasets) {
    const cat = ds.category ?? 'ekonomi-pdrb';
    countsByCategory.set(cat, (countsByCategory.get(cat) ?? 0) + 1);
  }

  const displayed = variant === 'home' ? filtered.slice(0, 6) : filtered;

  return (
    <div className="space-y-5">
      {variant === 'catalog' && (
        <div className="space-y-3 rounded-lg border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 sm:max-w-md">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari indikator, tab spreadsheet, atau topik..."
                aria-label="Cari indikator dalam katalog publik"
                className="h-10 w-full rounded-md border border-border-strong bg-surface pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-[var(--ui-focus-ring)]"
              />
            </div>
            <p className="text-xs font-medium tabular-nums text-text-muted">
              Menampilkan <strong className="text-text-primary">{filtered.length}</strong> dari{' '}
              {datasets.length} indikator aktif
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter bidang tematik">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                selectedCategory === 'all'
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-surface text-text-secondary hover:border-primary hover:text-primary'
              }`}
            >
              Semua Bidang ({datasets.length})
            </button>
            {DOMAIN_CATEGORIES.map((cat) => {
              const count = countsByCategory.get(cat.slug) ?? 0;
              if (count === 0) return null;
              const active = selectedCategory === cat.slug;
              return (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => setSelectedCategory(cat.slug)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border bg-surface text-text-secondary hover:border-primary hover:text-primary'
                  }`}
                >
                  {cat.shortLabel} ({count})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {displayed.length === 0 ? (
        <EmptyStatePanel
          title="Indikator tidak ditemukan"
          description="Ubah kata kunci pencarian atau pilih 'Semua Bidang' untuk menampilkan seluruh indikator publik aktif."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {displayed.map((ds) => (
            <IndicatorSparklineCard key={ds.slug} dataset={ds} showCategoryBadge />
          ))}
        </div>
      )}
    </div>
  );
}
