import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const ALLOWED_STATIC_TAGS = new Set(['home', 'glossary', 'search-index']);
const DATASET_TAG_RE = /^dataset:[a-z0-9][a-z0-9-]{0,63}$/;

const revalidateBodySchema = z.object({
  tags: z.array(z.string().min(1).max(80)).min(1).max(20),
});

/** Perbandingan constant-time sederhana untuk runtime Edge/Workers tanpa bocor timing. */
export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

export function isAllowedRevalidateTag(tag: string): boolean {
  return ALLOWED_STATIC_TAGS.has(tag) || DATASET_TAG_RE.test(tag);
}

/**
 * PEP-4: Endpoint On-Demand Revalidation yang dipanggil oleh Backend Go / syncctl
 * setelah transaksi commit versi baru atau rollback (ROLES_PERMISSIONS.md §3.2).
 */
export async function POST(request: Request) {
  const configuredSecret = (process.env.REVALIDATE_SECRET ?? '').trim();
  const authHeader = (request.headers.get('authorization') ?? '').trim();

  if (!configuredSecret || !authHeader.startsWith('Bearer ')) {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/UNAUTHORIZED',
        title: 'Unauthorized',
        status: 401,
        detail: 'Bearer REVALIDATE_SECRET tidak valid atau belum terkonfigurasi.',
        instance: '/api/revalidate',
      },
      { status: 401, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
    );
  }

  const provided = authHeader.slice('Bearer '.length).trim();
  if (!constantTimeEqual(provided, configuredSecret)) {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/UNAUTHORIZED',
        title: 'Unauthorized',
        status: 401,
        detail: 'Bearer REVALIDATE_SECRET tidak valid.',
        instance: '/api/revalidate',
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
        instance: '/api/revalidate',
      },
      { status: 400, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
    );
  }

  const parsed = revalidateBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/INVALID_PAYLOAD',
        title: 'Bad Request',
        status: 400,
        detail: 'Field tags wajib berupa array string (1..20 item).',
        instance: '/api/revalidate',
      },
      { status: 400, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
    );
  }

  const invalidTag = parsed.data.tags.find((t) => !isAllowedRevalidateTag(t));
  if (invalidTag) {
    return NextResponse.json(
      {
        type: 'https://sinergi.internal/errors/INVALID_TAG',
        title: 'Bad Request',
        status: 400,
        detail: 'Tag revalidasi tidak termasuk daftar whitelist resmi.',
        instance: '/api/revalidate',
      },
      { status: 400, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
    );
  }

  for (const tag of parsed.data.tags) {
    revalidateTag(tag);
  }

  return NextResponse.json(
    {
      revalidated: true,
      tags: parsed.data.tags,
      timestamp: new Date().toISOString(),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
