import Link from 'next/link';

import { evaluateDbReadiness, pingNeonDatabase } from '@/lib/db/readiness';

export const dynamic = 'force-dynamic';

interface DatabaseHealthStatus {
  ready: boolean;
  connected: boolean;
  statusLabel: string;
}

async function checkPublicDatabaseHealth(): Promise<DatabaseHealthStatus> {
  const appEnv = process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development';
  const dbUrl = (process.env.DATABASE_URL_PUBLIC ?? '').trim();
  const configured = dbUrl.length > 0;
  const reachable = configured ? await pingNeonDatabase(dbUrl) : false;
  const evaluation = evaluateDbReadiness(appEnv, configured, reachable);

  switch (evaluation.database) {
    case 'connected':
      return {
        ready: true,
        connected: true,
        statusLabel: 'Terhubung ke Neon PostgreSQL 16 (SELECT 1 OK)',
      };
    case 'unreachable':
      return {
        ready: false,
        connected: false,
        statusLabel: 'Database terkonfigurasi tetapi tidak dapat dijangkau (fail-closed)',
      };
    case 'unconfigured':
      return {
        ready: false,
        connected: false,
        statusLabel: 'DATABASE_URL_PUBLIC belum dipasang di Cloudflare Workers Secrets',
      };
    default:
      return {
        ready: true,
        connected: false,
        statusLabel: 'Mode pengembangan lokal (DATABASE_URL_PUBLIC opsional)',
      };
  }
}

export default async function HomePage() {
  const dbStatus = await checkPublicDatabaseHealth();

  return (
    <main id="main-content" className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-lg border border-border bg-surface p-6 shadow-sm sm:p-8">
        <div className="mb-4 inline-flex items-center gap-2 rounded-pill bg-primary-subtle px-3 py-1 text-xs font-semibold uppercase tracking-wider text-primary">
          <span>Fase F0 · Walking Skeleton</span>
        </div>

        <h1 className="text-3xl font-bold tracking-tight text-text-primary sm:text-4xl">
          Hello SINERGI
        </h1>
        <p className="mt-3 max-w-[70ch] text-base text-text-secondary">
          Sistem Informasi Neraca Terintegrasi (
          <code className="font-mono text-sm">nerasync-dashboard</code>) — kerangka awal monorepo
          Next.js 15 di Cloudflare Workers, PostgreSQL 16 (Neon), dan pipeline sinkronisasi Go telah
          siap untuk tahap implementasi dataset PDRB Lapangan Usaha dan Pengeluaran.
        </p>

        <section aria-labelledby="status-sistem-heading" className="mt-8 grid gap-4 sm:grid-cols-2">
          <h2 id="status-sistem-heading" className="sr-only">
            Status Koneksi Kerangka Sistem
          </h2>

          <div className="rounded-lg border border-border bg-surface-alt p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Frontend Edge Shell
            </p>
            <p className="mt-1 text-lg font-semibold text-text-primary">
              Cloudflare Workers · Next.js 15
            </p>
            <p className="mt-2 text-sm text-status-success">▲ Siap (Zero-Login Public Shell)</p>
          </div>

          <div className="rounded-lg border border-border bg-surface-alt p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Koneksi Database Publik (/api/readyz)
            </p>
            <p className="mt-1 text-lg font-semibold text-text-primary">
              Neon PostgreSQL 16 (Serverless HTTP)
            </p>
            <p
              className={`mt-2 text-sm font-medium ${
                dbStatus.connected ? 'text-status-success' : 'text-status-warning'
              }`}
            >
              {dbStatus.connected ? `▲ ${dbStatus.statusLabel}` : `* ${dbStatus.statusLabel}`}
            </p>
          </div>
        </section>

        <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-border pt-6 text-sm text-text-secondary">
          <span>Belum ada angka statistik yang ditayangkan pada fase inisiasi ini.</span>
          <Link
            href="/api/health"
            className="font-medium text-primary underline underline-offset-4 hover:text-primary-hover"
          >
            Cek JSON /api/health
          </Link>
          <Link
            href="/api/readyz"
            className="font-medium text-primary underline underline-offset-4 hover:text-primary-hover"
          >
            Cek JSON /api/readyz
          </Link>
        </div>
      </div>
    </main>
  );
}
