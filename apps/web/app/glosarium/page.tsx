import type { Metadata } from 'next';

import { Badge } from '@/components/ui/badge';
import { GlossaryBrowser } from '@/features/glossary/GlossaryBrowser';
import { STATIC_GLOSSARY_ENTRIES } from '@/lib/content/glossary';
import { queryPublicGlossaryFromNeon } from '@/lib/db/public-reader';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Glosarium Statistik',
  description:
    'Kamus istilah Neraca Wilayah BPS dalam bahasa awam (PDRB, ADHB, ADHK, YoY, QtQ, CtC, Indeks Implisit, & status angka).',
};

export default async function GlossaryPage() {
  const dbItems = await queryPublicGlossaryFromNeon();
  const items =
    dbItems.length > 0
      ? dbItems
      : STATIC_GLOSSARY_ENTRIES.map((g) => ({
          slug: g.slug,
          term: g.term,
          definition_md: g.definitionMd,
          related_terms: g.relatedTerms,
        }));

  return (
    <main id="main-content" className="mx-auto max-w-[1280px] space-y-6 px-4 py-8 md:px-6 lg:px-8">
      <header className="border-b border-border pb-5">
        <Badge variant="info" className="mb-2">
          Kamus Istilah Awam
        </Badge>
        <h1 className="text-2xl font-bold tracking-tight text-text-primary md:text-3xl">
          Glosarium Neraca Wilayah
        </h1>
        <p className="mt-1 max-w-[70ch] text-sm text-text-secondary md:text-base">
          Panduan ringkas memahami istilah statistik yang digunakan pada tabel dan grafik PDRB.
        </p>
      </header>

      <GlossaryBrowser items={items} />
    </main>
  );
}
