import { NextResponse } from 'next/server';

import { queryPublicDatasetsFromNeon } from '@/lib/db/public-reader';

const CACHE_HEADER = 'public, max-age=60, s-maxage=600, stale-while-revalidate=86400';

export async function GET() {
  const datasets = await queryPublicDatasetsFromNeon();
  return NextResponse.json(
    {
      datasets,
      updated_at: new Date().toISOString(),
    },
    { status: 200, headers: { 'Cache-Control': CACHE_HEADER } },
  );
}
