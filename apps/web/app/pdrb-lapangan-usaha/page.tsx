import type { Metadata } from 'next';
import { Suspense } from 'react';

import { SkeletonCard } from '@/components/ui/state-panels';
import { DatasetAnalyticsView } from '@/features/datasets/components/DatasetAnalyticsView';

export const metadata: Metadata = {
  title: 'PDRB Lapangan Usaha',
  description:
    'Eksplorasi interaktif 17 kategori PDRB Lapangan Usaha (ADHB, ADHK, YoY, QtQ, CtC, Sumber Pertumbuhan, dan Distribusi).',
};

export default function PdrbLapanganUsahaPage() {
  return (
    <main id="main-content" className="mx-auto max-w-[1280px] px-4 py-8 md:px-6 lg:px-8">
      <Suspense fallback={<SkeletonCard className="h-[420px]" />}>
        <DatasetAnalyticsView
          slug="pdrb-lapangan-usaha"
          pageTitle="PDRB Menurut Lapangan Usaha"
          pageSubtitle="Analisis perkembangan 17 kategori ekonomi dan subkategori, struktur kontribusi, sumber pertumbuhan, serta tabel hierarki."
          defaultBasis="ADHK"
        />
      </Suspense>
    </main>
  );
}
