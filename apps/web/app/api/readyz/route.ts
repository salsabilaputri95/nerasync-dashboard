import { NextResponse } from 'next/server';

import { evaluateDbReadiness, pingNeonDatabase } from '@/lib/db/readiness';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const appEnv = process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development';
  const dbUrl = (process.env.DATABASE_URL_PUBLIC ?? '').trim();
  const configured = dbUrl.length > 0;
  const reachable = configured ? await pingNeonDatabase(dbUrl) : false;

  const evaluation = evaluateDbReadiness(appEnv, configured, reachable);
  const timestamp = new Date().toISOString();

  if (!evaluation.ready) {
    return NextResponse.json(
      {
        type: 'https://sinergi.bps.go.id/problems/service-unavailable',
        title: 'Service Unavailable',
        status: 503,
        detail: 'Koneksi ke penyimpanan data publik belum siap melayani permintaan.',
        instance: new URL(request.url).pathname,
        error_code: 'SERVICE_UNAVAILABLE',
        database: evaluation.database,
        timestamp,
      },
      {
        status: 503,
        headers: {
          'Content-Type': 'application/problem+json',
          'Cache-Control': 'no-store',
        },
      },
    );
  }

  return NextResponse.json(
    {
      status: evaluation.status,
      service: 'sinergi-web',
      phase: 'F0',
      database: evaluation.database,
      timestamp,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  );
}
