import { NextResponse } from 'next/server';
import { z } from 'zod';

import { executeCronSync } from '@/lib/db/ops-writer';
import { verifyBearerSecret } from '@/lib/security/webhook';

const cronSyncSchema = z.object({
  source_key: z.string().trim().max(64).optional().default(''),
  mode: z.string().trim().max(32).optional().default('cron'),
});

/** PEP-3: Endpoint Fallback Cron Sync yang dipanggil oleh .github/workflows/cron-sync.yml. */
export async function POST(request: Request) {
  const secret = (process.env.CRON_SECRET ?? '').trim();
  if (!verifyBearerSecret(request.headers.get('authorization'), secret)) {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/UNAUTHORIZED',
        title: 'Unauthorized',
        status: 401,
        detail: 'Bearer CRON_SECRET tidak valid atau belum terkonfigurasi.',
        instance: '/api/v1/internal/cron/sync',
      },
      { status: 401, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
    );
  }

  let body: unknown = {};
  try {
    const raw = await request.text();
    if (raw.trim().length > 0) {
      body = JSON.parse(raw);
    }
  } catch {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/INVALID_PAYLOAD',
        title: 'Bad Request',
        status: 400,
        detail: 'Body JSON tidak valid.',
        instance: '/api/v1/internal/cron/sync',
      },
      { status: 400, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
    );
  }

  const parsed = cronSyncSchema.safeParse(body);
  const sourceKey = parsed.success ? parsed.data.source_key : '';

  const res = await executeCronSync(sourceKey);
  if (!res.ok) {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/CRON_SYNC_FAILED',
        title: 'Error',
        status: res.statusCode,
        detail: res.detail,
        instance: '/api/v1/internal/cron/sync',
      },
      {
        status: res.statusCode,
        headers: { 'Content-Type': 'application/problem+json; charset=utf-8' },
      },
    );
  }

  return NextResponse.json(res, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
