import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { executeAuditedRollback } from '@/lib/db/ops-writer';
import { verifyBearerSecret } from '@/lib/security/webhook';

const rollbackBodySchema = z.object({
  target_version_id: z.string().trim().min(10).max(64),
  reason: z.string().trim().min(3).max(500),
  actor: z.string().trim().min(2).max(160).optional().default('ops-github-actions'),
});

/** PEP-3: Endpoint Rollback Darurat Ber-Audit yang dipanggil oleh .github/workflows/ops-rollback.yml. */
export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const token = (process.env.INTERNAL_API_TOKEN ?? '').trim();

  if (!verifyBearerSecret(request.headers.get('authorization'), token)) {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/UNAUTHORIZED',
        title: 'Unauthorized',
        status: 401,
        detail: 'Bearer INTERNAL_API_TOKEN tidak valid atau belum terkonfigurasi.',
        instance: `/api/v1/internal/datasets/${slug}/rollback`,
      },
      { status: 401, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/INVALID_PAYLOAD',
        title: 'Bad Request',
        status: 400,
        detail: 'Body JSON tidak valid.',
        instance: `/api/v1/internal/datasets/${slug}/rollback`,
      },
      { status: 400, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
    );
  }

  const parsed = rollbackBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/INVALID_PAYLOAD',
        title: 'Bad Request',
        status: 400,
        detail: 'Field target_version_id dan reason (>= 3 karakter) wajib diisi.',
        instance: `/api/v1/internal/datasets/${slug}/rollback`,
      },
      { status: 400, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
    );
  }

  const res = await executeAuditedRollback({
    slug,
    targetVersionId: parsed.data.target_version_id,
    reason: parsed.data.reason,
    actor: parsed.data.actor,
  });

  if (!res.ok) {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/ROLLBACK_FAILED',
        title: res.statusCode === 404 ? 'Not Found' : 'Error',
        status: res.statusCode,
        detail: res.detail,
        instance: `/api/v1/internal/datasets/${slug}/rollback`,
      },
      {
        status: res.statusCode,
        headers: { 'Content-Type': 'application/problem+json; charset=utf-8' },
      },
    );
  }

  revalidateTag('public-datasets');
  revalidateTag(`dataset:${slug}`);

  return NextResponse.json(res, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
