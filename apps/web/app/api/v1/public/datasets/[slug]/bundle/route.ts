import { NextResponse } from 'next/server';

import { queryPublicDatasetBundleFromNeon } from '@/lib/db/public-reader';

const CACHE_HEADER = 'public, max-age=60, s-maxage=600, stale-while-revalidate=86400';

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const bundle = await queryPublicDatasetBundleFromNeon(slug);

  if (!bundle) {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/RESOURCE_NOT_FOUND',
        title: 'Not Found',
        status: 404,
        detail: 'Resource tidak ditemukan atau belum tersedia untuk publik.',
        instance: `/api/v1/public/datasets/${slug}/bundle`,
      },
      { status: 404, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
    );
  }

  const etag = `"v${bundle.dataset.version_no}-${bundle.dataset.checksum.slice(0, 12)}"`;
  return NextResponse.json(bundle, {
    status: 200,
    headers: {
      'Cache-Control': CACHE_HEADER,
      ETag: etag,
    },
  });
}
