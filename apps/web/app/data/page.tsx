import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyStatePanel } from '@/components/ui/state-panels';
import { queryPublicDatasetsFromNeon } from '@/lib/db/public-reader';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Penjelajah Data & Katalog Dataset',
  description:
    'Daftar lengkap dataset publik Neraca Wilayah BPS yang tersedia untuk ditelusuri dan diunduh.',
};

export default async function DataCatalogPage() {
  const datasets = await queryPublicDatasetsFromNeon();

  return (
    <main id="main-content" className="mx-auto max-w-[1280px] space-y-6 px-4 py-8 md:px-6 lg:px-8">
      <header className="border-b border-border pb-5">
        <Badge variant="info" className="mb-2">
          Katalog Terbuka · Tanpa Login
        </Badge>
        <h1 className="text-2xl font-bold tracking-tight text-text-primary md:text-3xl">
          Penjelajah Data Publik
        </h1>
        <p className="mt-1 max-w-[70ch] text-sm text-text-secondary md:text-base">
          Pilih dataset aktif untuk menelusuri grafik interaktif, tabel pivot hierarki, metadata
          rilis, sitasi resmi, dan unduhan CSV/XLSX.
        </p>
      </header>

      {datasets.length === 0 ? (
        <EmptyStatePanel
          title="Katalog dataset publik masih kosong"
          description="Belum ada versi dataset berstatus Published di basis data publik. Dataset akan tampil otomatis segera setelah Tim Neraca memublikasikan rilis dari Google Sheets."
        />
      ) : (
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
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
