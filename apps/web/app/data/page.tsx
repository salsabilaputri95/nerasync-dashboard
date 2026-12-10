import type { Metadata } from 'next';

import { Badge } from '@/components/ui/badge';
import { ActiveDatasetsCatalog } from '@/features/datasets/components/ActiveDatasetsCatalog';

export const metadata: Metadata = {
  title: 'Penjelajah Data & Katalog Dataset',
  description:
    'Daftar lengkap dataset publik Neraca Wilayah BPS yang tersedia untuk ditelusuri dan diunduh.',
};

export default function DataCatalogPage() {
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

      <ActiveDatasetsCatalog variant="catalog" />
    </main>
  );
}
