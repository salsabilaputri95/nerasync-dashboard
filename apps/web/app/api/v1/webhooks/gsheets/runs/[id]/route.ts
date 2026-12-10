import { NextResponse } from 'next/server';

import { getWebhookSyncRun } from '@/lib/db/ops-writer';
import { verifyRunStatusSignature } from '@/lib/security/webhook';

function problemJson(status: number, code: string, title: string, detail: string, runId: string) {
  return NextResponse.json(
    {
      type: `https://sinergi.internal/errors/${code}`,
      title,
      status,
      detail,
      instance: `/api/v1/webhooks/gsheets/runs/${runId}`,
    },
    { status, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
  );
}

/**
 * PEP-2: Endpoint Polling Status Sync Run untuk Sidebar Google Sheets (apps-script/Code.gs).
 * Memverifikasi HMAC-SHA256 "{runId}:{timestamp}".
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const secret = (process.env.SINERGI_WEBHOOK_SECRET ?? '').trim();
  const timestamp = request.headers.get('x-sinergi-timestamp') ?? '';
  const signature = request.headers.get('x-sinergi-signature') ?? '';

  const sigCheck = await verifyRunStatusSignature({
    secret,
    runId: id,
    timestamp,
    signature,
  });

  if (!sigCheck.ok) {
    return problemJson(
      401,
      'INVALID_WEBHOOK_SIGNATURE',
      'Unauthorized',
      sigCheck.reason ?? 'Autentikasi HMAC polling ditolak.',
      id,
    );
  }

  const run = await getWebhookSyncRun(id);
  if (!run) {
    return problemJson(404, 'RESOURCE_NOT_FOUND', 'Not Found', 'Sync run tidak ditemukan.', id);
  }

  return NextResponse.json(run, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
