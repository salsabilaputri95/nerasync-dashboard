import { NextResponse } from 'next/server';

import { STATIC_GLOSSARY_ENTRIES } from '@/lib/content/glossary';
import { queryPublicDatasetsFromNeon, queryPublicGlossaryFromNeon } from '@/lib/db/public-reader';

const CACHE_HEADER = 'public, max-age=60, s-maxage=300';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') ?? '').trim().slice(0, 100);
  const qLower = q.toLowerCase();

  if (!qLower) {
    return NextResponse.json(
      { datasets: [], classifications: [], glossary: [] },
      { status: 200, headers: { 'Cache-Control': CACHE_HEADER } },
    );
  }

  const [datasets, dbGlossary] = await Promise.all([
    queryPublicDatasetsFromNeon(),
    queryPublicGlossaryFromNeon(),
  ]);

  const glossaryPool =
    dbGlossary.length > 0
      ? dbGlossary
      : STATIC_GLOSSARY_ENTRIES.map((g) => ({
          slug: g.slug,
          term: g.term,
          definition_md: g.definitionMd,
          related_terms: g.relatedTerms,
        }));

  const matchedDatasets = datasets.filter(
    (d) =>
      d.title.toLowerCase().includes(qLower) ||
      d.slug.toLowerCase().includes(qLower) ||
      (d.description?.toLowerCase().includes(qLower) ?? false),
  );

  const matchedGlossary = glossaryPool.filter(
    (g) =>
      g.term.toLowerCase().includes(qLower) ||
      g.definition_md.toLowerCase().includes(qLower) ||
      g.slug.toLowerCase().includes(qLower),
  );

  return NextResponse.json(
    {
      datasets: matchedDatasets,
      classifications: [],
      glossary: matchedGlossary,
    },
    { status: 200, headers: { 'Cache-Control': CACHE_HEADER } },
  );
}
