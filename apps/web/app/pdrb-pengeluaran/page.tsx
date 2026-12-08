import type { Metadata } from 'next';
import { Suspense } from 'react';

import { SkeletonCard } from '@/components/ui/state-panels';
import { DatasetAnalyticsView } from '@/features/datasets/components/DatasetAnalyticsView';

export const metadata: Metadata = {
  title: 'PDRB Pengeluaran',
  description:
    'Eksplorasi interaktif PDRB Menurut Pengeluaran (Konsumsi Rumah Tangga, LNPRT, Pemerintah, PMTB, Inventori, dan Net Ekspor).',
};

export default function PdrbPengeluaranPage() {
  return (
    <main id="main-content" className="mx-auto max-w-[1280px] px-4 py-8 md:px-6 lg:px-8">
      <Suspense fallback={<SkeletonCard className="h-[420px]" />}>
        <DatasetAnalyticsView
          slug="pdrb-pengeluaran"
          pageTitle="PDRB Menurut Pengeluaran"
          pageSubtitle="Komposisi permintaan akhir wilayah mencakup konsumsi rumah tangga, pemerintah, investasi (PMTB), perubahan inventori, dan net ekspor."
          defaultBasis="ADHK"
        />
      </Suspense>
    </main>
  );
}
