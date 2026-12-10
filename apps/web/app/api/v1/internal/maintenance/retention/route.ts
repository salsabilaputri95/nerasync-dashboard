import { NextResponse } from 'next/server';

import { executeRetentionMaintenance } from '@/lib/db/ops-writer';
import { verifyBearerSecret } from '@/lib/security/webhook';

/** PEP-3: Endpoint Maintenance Retensi Harian yang dipanggil oleh .github/workflows/backup.yml. */
export async function POST(request: Request) {
  const secret = (process.env.CRON_SECRET ?? '').trim();
  if (!verifyBearerSecret(request.headers.get('authorization'), secret)) {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/UNAUTHORIZED',
        title: 'Unauthorized',
        status: 401,
        detail: 'Bearer CRON_SECRET tidak valid atau belum terkonfigurasi.',
        instance: '/api/v1/internal/maintenance/retention',
      },
      { status: 401, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
    );
  }

  const res = await executeRetentionMaintenance();
  if (!res.ok) {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/RETENTION_FAILED',
        title: 'Error',
        status: res.statusCode,
        detail: res.detail,
        instance: '/api/v1/internal/maintenance/retention',
      },
      {
        status: res.statusCode,
        headers: { 'Content-Type': 'application/problem+json; charset=utf-8' },
      },
    );
  }

  return NextResponse.json(res, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
