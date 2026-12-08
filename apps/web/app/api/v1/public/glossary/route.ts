import { NextResponse } from 'next/server';

import { STATIC_GLOSSARY_ENTRIES } from '@/lib/content/glossary';
import { queryPublicGlossaryFromNeon } from '@/lib/db/public-reader';

const CACHE_HEADER = 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400';

export async function GET() {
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

  return NextResponse.json({ items }, { status: 200, headers: { 'Cache-Control': CACHE_HEADER } });
}
