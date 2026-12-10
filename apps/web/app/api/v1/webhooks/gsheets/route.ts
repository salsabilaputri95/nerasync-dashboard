import { NextResponse } from 'next/server';
import { z } from 'zod';

import { recordWebhookSyncRun } from '@/lib/db/ops-writer';
import { verifyWebhookSignature, WEBHOOK_MAX_PAYLOAD_BYTES } from '@/lib/security/webhook';

const webhookBodySchema = z.object({
  source_key: z
    .string()
    .trim()
    .regex(/^[a-z0-9_]{3,64}$/),
  event: z.enum(['validate', 'publish']),
  actor_email: z.string().trim().max(160).optional().default(''),
  spreadsheet_id: z.string().trim().min(5).max(160),
  publish_at: z.string().trim().max(64).optional(),
});

function problemJson(status: number, code: string, title: string, detail: string) {
  return NextResponse.json(
    {
      type: `https://sinergi.internal/errors/${code}`,
      title,
      status,
      detail,
      instance: '/api/v1/webhooks/gsheets',
    },
    { status, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
  );
}

/**
 * PEP-2: Endpoint Webhook Publikasi & Dry-run Google Sheets (apps-script/Code.gs).
 * Memverifikasi HMAC-SHA256 + Timestamp (<= 300s) + Nonce (anti-replay di Neon).
 */
export async function POST(request: Request) {
  const secret = (process.env.SINERGI_WEBHOOK_SECRET ?? '').trim();
  const rawBody = await request.text();

  if (new TextEncoder().encode(rawBody).byteLength > WEBHOOK_MAX_PAYLOAD_BYTES) {
    return problemJson(413, 'PAYLOAD_TOO_LARGE', 'Payload Too Large', 'Payload webhook > 16 KB.');
  }

  const timestamp = request.headers.get('x-sinergi-timestamp') ?? '';
  const nonce = request.headers.get('x-sinergi-nonce') ?? '';
  const signature = request.headers.get('x-sinergi-signature') ?? '';

  const sigCheck = await verifyWebhookSignature({
    secret,
    timestamp,
    nonce,
    rawBody,
    signature,
  });

  if (!sigCheck.ok) {
    return problemJson(
      401,
      'INVALID_WEBHOOK_SIGNATURE',
      'Unauthorized',
      sigCheck.reason ?? 'Autentikasi HMAC webhook ditolak.',
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return problemJson(400, 'INVALID_PAYLOAD', 'Bad Request', 'Body JSON tidak valid.');
  }

  const parsed = webhookBodySchema.safeParse(parsedJson);
  if (!parsed.success) {
    return problemJson(
      400,
      'INVALID_PAYLOAD',
      'Bad Request',
      'Field source_key, event (validate|publish), dan spreadsheet_id wajib valid.',
    );
  }

  const runResult = await recordWebhookSyncRun({
    sourceKey: parsed.data.source_key,
    event: parsed.data.event,
    actorEmail: parsed.data.actor_email,
    spreadsheetId: parsed.data.spreadsheet_id,
    nonce: nonce.trim(),
    ...(parsed.data.publish_at ? { publishAt: parsed.data.publish_at } : {}),
  });

  if (!runResult.ok) {
    return problemJson(
      runResult.statusCode,
      runResult.statusCode === 401 ? 'REPLAY_DETECTED' : 'SYNC_RUN_ERROR',
      runResult.statusCode === 401 ? 'Unauthorized' : 'Error',
      runResult.detail ?? 'Gagal memproses webhook sinkronisasi.',
    );
  }

  return NextResponse.json(
    {
      sync_run_id: runResult.sync_run_id,
      status: runResult.status,
      source_key: runResult.source_key,
      timestamp: new Date().toISOString(),
    },
    { status: 202, headers: { 'Cache-Control': 'no-store' } },
  );
}
