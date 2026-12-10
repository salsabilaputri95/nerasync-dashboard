import { constantTimeEqual } from '@/lib/security/revalidate';

export const WEBHOOK_MAX_CLOCK_SKEW_SECONDS = 300;
export const WEBHOOK_MAX_PAYLOAD_BYTES = 16 * 1024;

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] ?? 0;
    out += (b < 16 ? '0' : '') + b.toString(16);
  }
  return out;
}

/** Menghitung HMAC-SHA256 hex lowercase memakai Web Crypto API (kompatibel Node 22 & Cloudflare Workers). */
export async function computeHmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return bytesToHex(new Uint8Array(sigBuf));
}

export interface SignatureVerifyResult {
  ok: boolean;
  reason?: string;
}

/**
 * PEP-2: Memverifikasi tanda tangan HMAC-SHA256 POST /api/v1/webhooks/gsheets.
 * Format kanonik 100% sinkron dengan apps-script/Code.gs & Go SignWebhookPayload:
 *   "{timestamp}.{nonce}.{rawBody}" -> "sha256=<hex>"
 */
export async function verifyWebhookSignature(params: {
  secret: string;
  timestamp: string;
  nonce: string;
  rawBody: string;
  signature: string;
  nowSeconds?: number;
}): Promise<SignatureVerifyResult> {
  const secret = params.secret.trim();
  const timestamp = params.timestamp.trim();
  const nonce = params.nonce.trim();
  const signature = params.signature.trim();

  if (!secret) {
    return { ok: false, reason: 'Webhook secret belum terkonfigurasi.' };
  }
  if (!timestamp || !nonce || !signature) {
    return { ok: false, reason: 'Header X-Sinergi-Timestamp, Nonce, dan Signature wajib diisi.' };
  }
  if (nonce.length < 16 || nonce.length > 128) {
    return { ok: false, reason: 'Panjang X-Sinergi-Nonce harus antara 16 hingga 128 karakter.' };
  }
  if (!signature.startsWith('sha256=')) {
    return { ok: false, reason: 'Format X-Sinergi-Signature harus diawali sha256=.' };
  }

  const tsNum = Number(timestamp);
  if (!Number.isInteger(tsNum) || tsNum <= 0) {
    return { ok: false, reason: 'Format X-Sinergi-Timestamp tidak valid.' };
  }

  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > WEBHOOK_MAX_CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: 'Timestamp webhook kedaluwarsa (> 300 detik).' };
  }

  const canonical = `${timestamp}.${nonce}.${params.rawBody}`;
  const expected = `sha256=${await computeHmacSha256Hex(secret, canonical)}`;
  if (!constantTimeEqual(signature, expected)) {
    return { ok: false, reason: 'Tanda tangan HMAC-SHA256 tidak cocok.' };
  }

  return { ok: true };
}

/**
 * PEP-2: Memverifikasi tanda tangan HMAC-SHA256 GET /api/v1/webhooks/gsheets/runs/{id}.
 * Format kanonik 100% sinkron dengan apps-script/Code.gs & Go SignRunStatusRequest:
 *   "{runId}:{timestamp}" -> "sha256=<hex>"
 */
export async function verifyRunStatusSignature(params: {
  secret: string;
  runId: string;
  timestamp: string;
  signature: string;
  nowSeconds?: number;
}): Promise<SignatureVerifyResult> {
  const secret = params.secret.trim();
  const runId = params.runId.trim();
  const timestamp = params.timestamp.trim();
  const signature = params.signature.trim();

  if (!secret) {
    return { ok: false, reason: 'Webhook secret belum terkonfigurasi.' };
  }
  if (!runId || !timestamp || !signature) {
    return {
      ok: false,
      reason: 'Parameter runId, X-Sinergi-Timestamp, dan Signature wajib diisi.',
    };
  }
  if (!signature.startsWith('sha256=')) {
    return { ok: false, reason: 'Format X-Sinergi-Signature harus diawali sha256=.' };
  }

  const tsNum = Number(timestamp);
  if (!Number.isInteger(tsNum) || tsNum <= 0) {
    return { ok: false, reason: 'Format X-Sinergi-Timestamp tidak valid.' };
  }

  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > WEBHOOK_MAX_CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: 'Timestamp polling status kedaluwarsa (> 300 detik).' };
  }

  const canonical = `${runId}:${timestamp}`;
  const expected = `sha256=${await computeHmacSha256Hex(secret, canonical)}`;
  if (!constantTimeEqual(signature, expected)) {
    return { ok: false, reason: 'Tanda tangan HMAC-SHA256 polling tidak cocok.' };
  }

  return { ok: true };
}

/** PEP-3: Memverifikasi Bearer Token internal/cron menggunakan constant-time comparison. */
export function verifyBearerSecret(authHeader: string | null, configuredSecret: string): boolean {
  const expected = configuredSecret.trim();
  const raw = (authHeader ?? '').trim();
  if (!expected || !raw.startsWith('Bearer ')) {
    return false;
  }
  const provided = raw.slice('Bearer '.length).trim();
  return constantTimeEqual(provided, expected);
}
