import type { Metadata } from 'next';

import { Badge } from '@/components/ui/badge';
import { GlobalSearchView } from '@/features/search/GlobalSearchView';
import { STATIC_GLOSSARY_ENTRIES } from '@/lib/content/glossary';
import { queryPublicDatasetsFromNeon, queryPublicGlossaryFromNeon } from '@/lib/db/public-reader';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Pencarian Global',
  description: 'Cari indikator publik PDRB, dataset aktif, dan kamus istilah statistik SINERGI.',
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const [datasets, dbGlossary] = await Promise.all([
    queryPublicDatasetsFromNeon(),
    queryPublicGlossaryFromNeon(),
  ]);

  const glossary =
    dbGlossary.length > 0
      ? dbGlossary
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
          Pencarian Publik
        </Badge>
        <h1 className="text-2xl font-bold tracking-tight text-text-primary md:text-3xl">
          Pencarian Dataset &amp; Glosarium
        </h1>
        <p className="mt-1 text-sm text-text-secondary md:text-base">
          Telusuri seluruh dataset yang berstatus terpublikasi dan istilah neraca wilayah.
        </p>
      </header>

      <GlobalSearchView initialQuery={q ?? ''} datasets={datasets} glossary={glossary} />
    </main>
  );
}
