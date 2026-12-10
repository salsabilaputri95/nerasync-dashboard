'use client';

import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyStatePanel, ErrorStatePanel, SkeletonCard } from '@/components/ui/state-panels';
import { usePublicDatasetsQuery } from '@/features/datasets/hooks/useDatasetQuery';

export interface ActiveDatasetsCatalogProps {
  variant: 'home' | 'catalog';
}

/** Daftar kartu dataset publik aktif yang diambil dari Edge API /api/v1/public/datasets. */
export function ActiveDatasetsCatalog({ variant }: ActiveDatasetsCatalogProps) {
  const { data: datasets, isLoading, isError, refetch } = usePublicDatasetsQuery();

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

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      {datasets.map((ds) => (
        <Card key={ds.slug} className="flex flex-col justify-between">
          <CardHeader>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <Badge variant="info">{ds.classification_scheme}</Badge>
              {ds.release_period && <Badge variant="neutral">{ds.release_period}</Badge>}
            </div>
            <CardTitle>{ds.title}</CardTitle>
            {ds.description && <CardDescription>{ds.description}</CardDescription>}
          </CardHeader>
          {variant === 'home' ? (
            <CardContent className="flex items-center justify-between gap-2 pt-0">
              <span className="text-xs tabular-nums text-text-muted">
                Versi #{ds.version_no} · {ds.unit}
              </span>
              <Link
                href={`/data/${ds.slug}`}
                className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
              >
                Detail
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </CardContent>
          ) : (
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-text-muted">
                <span>Versi #{ds.version_no}</span>
                <span>Satuan: {ds.unit}</span>
                {ds.base_year && <span>Tahun Dasar: {ds.base_year}</span>}
              </div>
              <Link
                href={`/data/${ds.slug}`}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
              >
                Buka Dataset &amp; Tabel
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </CardContent>
          )}
        </Card>
      ))}
    </div>
  );
}
