import { neon } from '@neondatabase/serverless';

export type DatabaseReadinessState =
  'connected' | 'unreachable' | 'unconfigured' | 'unconfigured_dev';

export interface ReadinessEvaluation {
  ready: boolean;
  status: 'ready' | 'not_ready';
  database: DatabaseReadinessState;
}

/**
 * Menilai kesiapan layanan secara fail-closed pada lingkungan produksi
 * (selaras dengan internal/domain/health.go dan ADR-13).
 */
export function evaluateDbReadiness(
  appEnv: string,
  configured: boolean,
  reachable: boolean,
): ReadinessEvaluation {
  const normalizedEnv = appEnv.trim().toLowerCase();

  if (configured && reachable) {
    return {
      ready: true,
      status: 'ready',
      database: 'connected',
    };
  }

  if (configured && !reachable) {
    return {
      ready: false,
      status: 'not_ready',
      database: 'unreachable',
    };
  }

  if (normalizedEnv === 'production') {
    return {
      ready: false,
      status: 'not_ready',
      database: 'unconfigured',
    };
  }

  return {
    ready: true,
    status: 'ready',
    database: 'unconfigured_dev',
  };
}

/**
 * Menguji keterjangkauan Neon PostgreSQL melalui HTTP fetch (@neondatabase/serverless)
 * tanpa membocorkan connection string ke respons atau log.
 */
export async function pingNeonDatabase(connectionString: string): Promise<boolean> {
  const trimmed = connectionString.trim();
  if (!trimmed) {
    return false;
  }

  try {
    const sql = neon(trimmed);
    const rows = (await sql`SELECT 1 AS ok`) as Array<{ ok?: number }>;
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
}
