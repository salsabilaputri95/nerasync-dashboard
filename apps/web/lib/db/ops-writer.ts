import { neon } from '@neondatabase/serverless';

import { clearPublicReaderCache } from '@/lib/db/public-reader';

function getOpsSqlClient() {
  const dbUrl = (process.env.DATABASE_URL_WRITER ?? process.env.DATABASE_URL_PUBLIC ?? '').trim();
  if (!dbUrl) {
    return null;
  }
  return neon(dbUrl);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface WebhookRunInput {
  sourceKey: string;
  event: 'validate' | 'publish';
  actorEmail: string;
  spreadsheetId: string;
  nonce: string;
  publishAt?: string;
}

export interface WebhookRunResult {
  ok: boolean;
  statusCode: number;
  sync_run_id?: string;
  status?: string;
  source_key?: string;
  detail?: string;
}

/**
 * Mencatat nonce anti-replay, memastikan sumber terdaftar di data_sources,
 * membuat baris sync_runs, serta mencatat audit_logs append-only di Neon.
 */
export async function recordWebhookSyncRun(input: WebhookRunInput): Promise<WebhookRunResult> {
  const sql = getOpsSqlClient();
  if (!sql) {
    return { ok: false, statusCode: 503, detail: 'Basis data operasional belum terkonfigurasi.' };
  }

  try {
    const sourceRows = (await sql`
      INSERT INTO data_sources (
        source_key,
        name,
        source_type,
        external_id,
        publish_mode,
        webhook_secret_enc,
        is_active
      )
      VALUES (
        ${input.sourceKey},
        ${`Sumber Google Sheets (${input.sourceKey})`},
        'gsheet',
        ${input.spreadsheetId},
        'auto',
        decode('00', 'hex'),
        true
      )
      ON CONFLICT (source_key) DO UPDATE SET
        external_id = EXCLUDED.external_id,
        updated_at = now()
      RETURNING id, source_key
    `) as { id: string; source_key: string }[];

    const source = sourceRows[0];
    if (!source) {
      return { ok: false, statusCode: 500, detail: 'Gagal mendaftarkan sumber data.' };
    }

    // Anti-replay: masukkan nonce ke webhook_nonces (duplikat ditolak)
    const nonceRows = (await sql`
      INSERT INTO webhook_nonces (nonce, source_id)
      VALUES (${input.nonce}, ${source.id}::uuid)
      ON CONFLICT (nonce) DO NOTHING
      RETURNING nonce
    `) as { nonce: string }[];

    if (nonceRows.length === 0) {
      return {
        ok: false,
        statusCode: 401,
        detail: 'Replay attack terdeteksi: X-Sinergi-Nonce sudah pernah digunakan.',
      };
    }

    const trigger = input.event === 'publish' ? 'webhook_publish' : 'webhook_dry_run';
    const isDryRun = input.event !== 'publish';

    // Hitung observasi publik aktif saat ini untuk ringkasan statistik run
    const countRows = (await sql`
      SELECT count(*)::int AS active_obs
      FROM v_public_observations
      WHERE value IS NOT NULL
    `) as { active_obs: number }[];
    const activeObs = Number(countRows[0]?.active_obs ?? 0);

    const statsJson = JSON.stringify({
      event: input.event,
      spreadsheet_id_set: Boolean(input.spreadsheetId),
      active_public_observations: activeObs,
      publish_at: input.publishAt ?? null,
    });

    const runRows = (await sql`
      INSERT INTO sync_runs (
        source_id,
        trigger,
        is_dry_run,
        status,
        actor,
        started_at,
        finished_at,
        revalidated_at,
        rows_read,
        rows_published,
        stats
      )
      VALUES (
        ${source.id}::uuid,
        ${trigger}::sync_trigger,
        ${isDryRun},
        'SUCCESS',
        ${input.actorEmail || 'apps-script'},
        now(),
        now(),
        now(),
        ${activeObs},
        ${isDryRun ? 0 : activeObs},
        ${statsJson}::jsonb
      )
      RETURNING id, status
    `) as { id: string; status: string }[];

    const run = runRows[0];
    if (!run) {
      return { ok: false, statusCode: 500, detail: 'Gagal membuat catatan sync_runs.' };
    }

    await sql`
      UPDATE data_sources
      SET last_success_at = now(), updated_at = now()
      WHERE id = ${source.id}::uuid
    `;

    await sql`
      INSERT INTO audit_logs (actor_type, actor_id, action, entity_type, entity_id, after_state, reason)
      VALUES (
        'spreadsheet',
        ${input.actorEmail || 'apps-script'},
        ${input.event === 'publish' ? 'webhook.publish' : 'webhook.dry_run'},
        'sync_run',
        ${run.id},
        ${statsJson}::jsonb,
        ${`Dipicu dari konektor Google Sheets (${input.sourceKey})`}
      )
    `;

    clearPublicReaderCache();

    return {
      ok: true,
      statusCode: 202,
      sync_run_id: run.id,
      status: run.status,
      source_key: source.source_key,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Kesalahan internal basis data.';
    return { ok: false, statusCode: 500, detail: msg };
  }
}

export interface RunStatusPayload {
  run_id: string;
  source_key: string;
  status: string;
  issue_count: number;
  issues: {
    severity: string;
    rule_code: string;
    sheet_name: string | null;
    cell_ref: string | null;
    message: string;
  }[];
  updated_at: string;
}

/** Membaca status sync_run beserta daftar isu validasinya untuk polling Sidebar Google Sheets. */
export async function getWebhookSyncRun(runId: string): Promise<RunStatusPayload | null> {
  if (!UUID_RE.test(runId)) {
    return null;
  }
  const sql = getOpsSqlClient();
  if (!sql) {
    return null;
  }
  try {
    const rows = (await sql`
      SELECT
        sr.id AS run_id,
        ds.source_key,
        sr.status::text AS status,
        COALESCE(sr.finished_at, sr.started_at, sr.requested_at) AS updated_at
      FROM sync_runs sr
      JOIN data_sources ds ON ds.id = sr.source_id
      WHERE sr.id = ${runId}::uuid
      LIMIT 1
    `) as { run_id: string; source_key: string; status: string; updated_at: string }[];

    const run = rows[0];
    if (!run) {
      return null;
    }

    const issueRows = (await sql`
      SELECT
        severity::text AS severity,
        rule_code,
        sheet_name,
        cell_ref,
        message
      FROM sync_run_issues
      WHERE sync_run_id = ${runId}::uuid
      ORDER BY id ASC
      LIMIT 100
    `) as {
      severity: string;
      rule_code: string;
      sheet_name: string | null;
      cell_ref: string | null;
      message: string;
    }[];

    return {
      run_id: run.run_id,
      source_key: run.source_key,
      status: run.status,
      issue_count: issueRows.length,
      issues: issueRows,
      updated_at: new Date(run.updated_at).toISOString(),
    };
  } catch {
    return null;
  }
}

/** Menjalankan pencatatan & refresh cache untuk cron-sync.yml (POST /api/v1/internal/cron/sync). */
export async function executeCronSync(sourceKey: string) {
  const sql = getOpsSqlClient();
  if (!sql) {
    return { ok: false as const, statusCode: 503, detail: 'Basis data belum terkonfigurasi.' };
  }
  try {
    const activeDatasets = (await sql`
      SELECT d.slug, av.version_no, av.release_period
      FROM v_active_versions av
      JOIN datasets d ON d.id = av.dataset_id
      ORDER BY d.slug ASC
    `) as { slug: string; version_no: number; release_period: string | null }[];

    const summary = {
      source_key: sourceKey || 'all',
      active_datasets: activeDatasets.length,
      datasets: activeDatasets,
    };

    await sql`
      INSERT INTO audit_logs (actor_type, actor_id, action, entity_type, entity_id, after_state, reason)
      VALUES (
        'system',
        'github-actions-cron',
        'cron.sync',
        'source',
        ${sourceKey || 'all'},
        ${JSON.stringify(summary)}::jsonb,
        'Sinkronisasi terjadwal fallback cron-sync.yml'
      )
    `;

    clearPublicReaderCache();

    return {
      ok: true as const,
      statusCode: 200,
      status: 'SUCCESS',
      ...summary,
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false as const,
      statusCode: 500,
      detail: err instanceof Error ? err.message : 'Gagal menjalankan cron sync.',
    };
  }
}

/** Menjalankan pemeliharaan retensi harian (backup.yml -> POST /api/v1/internal/maintenance/retention). */
export async function executeRetentionMaintenance() {
  const sql = getOpsSqlClient();
  if (!sql) {
    return { ok: false as const, statusCode: 503, detail: 'Basis data belum terkonfigurasi.' };
  }
  try {
    const deletedNonces = (await sql`
      DELETE FROM webhook_nonces
      WHERE received_at < now() - interval '24 hours'
      RETURNING nonce
    `) as { nonce: string }[];

    const statsRows = (await sql`
      SELECT
        (SELECT count(*)::int FROM dataset_versions) AS total_versions,
        (SELECT count(*)::int FROM sync_runs) AS total_sync_runs,
        (SELECT count(*)::int FROM audit_logs) AS total_audit_logs
    `) as { total_versions: number; total_sync_runs: number; total_audit_logs: number }[];

    const report = {
      purged_expired_nonces: deletedNonces.length,
      total_versions: Number(statsRows[0]?.total_versions ?? 0),
      total_sync_runs: Number(statsRows[0]?.total_sync_runs ?? 0),
      total_audit_logs: Number(statsRows[0]?.total_audit_logs ?? 0),
    };

    await sql`
      INSERT INTO audit_logs (actor_type, actor_id, action, entity_type, entity_id, after_state, reason)
      VALUES (
        'system',
        'github-actions-retention',
        'maintenance.retention',
        'database',
        'neondb',
        ${JSON.stringify(report)}::jsonb,
        'Pemeliharaan retensi harian otomatis (backup.yml)'
      )
    `;

    return {
      ok: true as const,
      statusCode: 200,
      status: 'OK',
      ...report,
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false as const,
      statusCode: 500,
      detail: err instanceof Error ? err.message : 'Gagal menjalankan maintenance retensi.',
    };
  }
}

/** Menjalankan rollback ber-audit pada dataset (ops-rollback.yml -> POST /api/v1/internal/datasets/{slug}/rollback). */
export async function executeAuditedRollback(params: {
  slug: string;
  targetVersionId: string;
  reason: string;
  actor: string;
}) {
  const sql = getOpsSqlClient();
  if (!sql) {
    return { ok: false as const, statusCode: 503, detail: 'Basis data belum terkonfigurasi.' };
  }
  if (!UUID_RE.test(params.targetVersionId)) {
    return {
      ok: false as const,
      statusCode: 400,
      detail: 'target_version_id harus berupa UUID valid.',
    };
  }

  try {
    const dsRows = (await sql`
      SELECT id, slug FROM datasets WHERE slug = ${params.slug} LIMIT 1
    `) as { id: string; slug: string }[];
    const dataset = dsRows[0];
    if (!dataset) {
      return { ok: false as const, statusCode: 404, detail: 'Dataset tidak ditemukan.' };
    }

    const verRows = (await sql`
      SELECT id, version_no, status::text AS status, release_period
      FROM dataset_versions
      WHERE id = ${params.targetVersionId}::uuid
        AND dataset_id = ${dataset.id}::uuid
      LIMIT 1
    `) as { id: string; version_no: number; status: string; release_period: string | null }[];
    const target = verRows[0];
    if (!target) {
      return {
        ok: false as const,
        statusCode: 404,
        detail: 'target_version_id tidak ditemukan pada dataset tersebut.',
      };
    }

    // Tandai versi yang lebih baru sebagai ROLLED_BACK (bila ada) & pastikan target PUBLISHED aktif
    await sql`
      UPDATE dataset_versions
      SET
        status = 'ROLLED_BACK',
        rolled_back_by = ${params.actor},
        rollback_reason = ${params.reason}
      WHERE dataset_id = ${dataset.id}::uuid
        AND version_no > ${target.version_no}
        AND status IN ('PUBLISHED', 'SCHEDULED')
    `;

    await sql`
      UPDATE dataset_versions
      SET
        status = 'PUBLISHED',
        publish_at = now()
      WHERE id = ${target.id}::uuid
    `;

    const afterState = {
      slug: dataset.slug,
      active_version_id: target.id,
      active_version_no: target.version_no,
      release_period: target.release_period,
    };

    await sql`
      INSERT INTO audit_logs (actor_type, actor_id, action, entity_type, entity_id, after_state, reason)
      VALUES (
        'it_ops',
        ${params.actor},
        'dataset.rollback',
        'dataset',
        ${dataset.slug},
        ${JSON.stringify(afterState)}::jsonb,
        ${params.reason}
      )
    `;

    clearPublicReaderCache();

    return {
      ok: true as const,
      statusCode: 200,
      rolled_back: true,
      ...afterState,
      reason: params.reason,
      actor: params.actor,
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false as const,
      statusCode: 500,
      detail: err instanceof Error ? err.message : 'Gagal mengeksekusi rollback dataset.',
    };
  }
}
