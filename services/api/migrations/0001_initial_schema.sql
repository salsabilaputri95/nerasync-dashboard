-- +goose Up
-- ============================================================================
-- SINERGI — Skema Awal Database (PostgreSQL 16, Neon Serverless)
-- Diselaraskan dengan docs/DATA_MODEL.md §9 & docs/SPREADSHEET_CONTRACT.md (F1)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pg_trgm;    -- pencarian fuzzy & substring
CREATE EXTENSION IF NOT EXISTS unaccent;   -- normalisasi diakritik

-- ---------- Tipe Enum ----------
CREATE TYPE source_type        AS ENUM ('gsheet', 'xlsx_drive');
CREATE TYPE publish_mode       AS ENUM ('auto', 'manual_review');
CREATE TYPE dataset_visibility AS ENUM ('public', 'hidden');
CREATE TYPE version_status     AS ENUM ('STAGED', 'NEEDS_REVIEW', 'SCHEDULED', 'PUBLISHED', 'REJECTED', 'ROLLED_BACK');
CREATE TYPE sync_trigger       AS ENUM ('webhook_publish', 'webhook_dry_run', 'webhook_change', 'cron', 'manual', 'activation');
CREATE TYPE sync_status        AS ENUM (
    'QUEUED', 'RUNNING', 'SUCCESS', 'SKIPPED_NO_CHANGE',
    'FAILED_VALIDATION', 'FAILED_SCHEMA_DRIFT', 'FAILED_SOURCE',
    'FAILED_INTERNAL', 'INTERRUPTED', 'BLOCKED_DRAFT'
);
CREATE TYPE issue_severity     AS ENUM ('error', 'warning', 'info');
CREATE TYPE price_basis        AS ENUM ('ADHB', 'ADHK', 'IMPLISIT', 'NA');
CREATE TYPE figure_status      AS ENUM ('tetap', 'sementara', 'sangat_sementara', 'revisi');

-- ---------- Audit & Keamanan ----------
CREATE TABLE audit_logs (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    occurred_at  timestamptz NOT NULL DEFAULT now(),
    actor_type   text NOT NULL CHECK (actor_type IN ('it_ops', 'system', 'spreadsheet')),
    actor_id     text,
    action       text NOT NULL,
    entity_type  text NOT NULL,
    entity_id    text,
    before_state jsonb,
    after_state  jsonb,
    reason       text,
    ip           inet,
    request_id   text
);
CREATE INDEX idx_audit_entity ON audit_logs (entity_type, entity_id, occurred_at DESC);

CREATE TABLE data_sources (
    id                             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_key                     text UNIQUE NOT NULL CHECK (source_key ~ '^[a-z0-9_]{3,64}$'),
    name                           text NOT NULL CHECK (length(trim(name)) > 0),
    source_type                    source_type NOT NULL,
    external_id                    text NOT NULL CHECK (length(trim(external_id)) > 0),
    config                         jsonb NOT NULL DEFAULT '{}'::jsonb,
    release_officers               text[] NOT NULL DEFAULT '{}',
    publish_mode                   publish_mode NOT NULL DEFAULT 'auto',
    webhook_secret_enc             bytea NOT NULL,
    webhook_secret_prev_enc        bytea,
    webhook_secret_prev_expires_at timestamptz,
    is_active                      boolean NOT NULL DEFAULT true,
    last_modified_remote           timestamptz,
    last_success_at                timestamptz,
    sync_lock_until                timestamptz,
    created_at                     timestamptz NOT NULL DEFAULT now(),
    updated_at                     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE webhook_nonces (
    nonce       text PRIMARY KEY CHECK (length(nonce) BETWEEN 16 AND 128),
    source_id   uuid NOT NULL REFERENCES data_sources(id) ON DELETE CASCADE,
    received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_webhook_nonces_received ON webhook_nonces (received_at);

-- ---------- Referensi & Katalog Dataset ----------
CREATE TABLE classifications (
    scheme         text NOT NULL CHECK (scheme IN ('PDRB_LU', 'PDRB_PENG', 'PDRB_KABKOTA')),
    code           text NOT NULL CHECK (code ~ '^[A-Z0-9.,_-]{1,32}$'),
    parent_code    text,
    name           text NOT NULL CHECK (length(trim(name)) > 0),
    short_name     text,
    level          smallint NOT NULL CHECK (level BETWEEN 0 AND 5),
    sort_order     integer NOT NULL CHECK (sort_order >= 0),
    aliases        text[] NOT NULL DEFAULT '{}',
    allow_negative boolean NOT NULL DEFAULT false,
    PRIMARY KEY (scheme, code),
    FOREIGN KEY (scheme, parent_code) REFERENCES classifications(scheme, code) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX idx_class_name_trgm ON classifications USING gin (name gin_trgm_ops);

CREATE TABLE datasets (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug                  text UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9-]{3,64}$'),
    title                 text NOT NULL CHECK (length(trim(title)) > 0),
    description           text,
    classification_scheme text NOT NULL CHECK (classification_scheme IN ('PDRB_LU', 'PDRB_PENG', 'PDRB_KABKOTA')),
    unit                  text NOT NULL,
    base_year             smallint CHECK (base_year IS NULL OR base_year BETWEEN 1990 AND 2100),
    visibility            dataset_visibility NOT NULL DEFAULT 'hidden',
    metadata              jsonb NOT NULL DEFAULT '{}'::jsonb,
    sort_order            integer NOT NULL DEFAULT 0,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE dataset_sources (
    dataset_id uuid NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
    source_id  uuid NOT NULL REFERENCES data_sources(id) ON DELETE CASCADE,
    PRIMARY KEY (dataset_id, source_id)
);

CREATE TABLE schema_mappings (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id        uuid NOT NULL REFERENCES data_sources(id) ON DELETE CASCADE,
    dataset_id       uuid NOT NULL REFERENCES datasets(id) ON DELETE RESTRICT,
    version          integer NOT NULL CHECK (version > 0),
    sheet_name       text NOT NULL CHECK (length(trim(sheet_name)) > 0),
    mapping          jsonb NOT NULL,
    validation_rules jsonb NOT NULL DEFAULT '[]'::jsonb,
    header_signature text NOT NULL CHECK (length(header_signature) = 64),
    is_active        boolean NOT NULL DEFAULT false,
    created_by       text NOT NULL DEFAULT 'tim-it',
    created_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (source_id, sheet_name, version)
);
CREATE UNIQUE INDEX uq_mapping_active ON schema_mappings (source_id, sheet_name) WHERE is_active;
CREATE INDEX idx_mapping_jsonb ON schema_mappings USING gin (mapping jsonb_path_ops);

-- ---------- Sinkronisasi, Versi, & Observasi ----------
CREATE TABLE sync_runs (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id        uuid NOT NULL REFERENCES data_sources(id) ON DELETE RESTRICT,
    trigger          sync_trigger NOT NULL,
    is_dry_run       boolean NOT NULL DEFAULT false,
    status           sync_status NOT NULL DEFAULT 'QUEUED',
    actor            text,
    idempotency_key  text UNIQUE,
    requested_at     timestamptz NOT NULL DEFAULT now(),
    started_at       timestamptz CHECK (started_at IS NULL OR started_at >= requested_at),
    finished_at      timestamptz CHECK (finished_at IS NULL OR finished_at >= started_at),
    revalidated_at   timestamptz,
    rows_read        integer CHECK (rows_read IS NULL OR rows_read >= 0),
    rows_published   integer CHECK (rows_published IS NULL OR rows_published >= 0),
    google_api_calls smallint CHECK (google_api_calls IS NULL OR google_api_calls >= 0),
    error_summary    text,
    stats            jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX idx_runs_source_time ON sync_runs (source_id, requested_at DESC);
CREATE INDEX idx_runs_status ON sync_runs (status) WHERE status IN ('QUEUED', 'RUNNING');

CREATE TABLE sync_run_issues (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    sync_run_id uuid NOT NULL REFERENCES sync_runs(id) ON DELETE CASCADE,
    severity    issue_severity NOT NULL,
    rule_code   text NOT NULL,
    sheet_name  text,
    cell_ref    text,
    message     text NOT NULL,
    context     jsonb
);
CREATE INDEX idx_issues_run ON sync_run_issues (sync_run_id, severity);

CREATE TABLE dataset_versions (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    dataset_id      uuid NOT NULL REFERENCES datasets(id) ON DELETE RESTRICT,
    version_no      integer NOT NULL CHECK (version_no > 0),
    sync_run_id     uuid REFERENCES sync_runs(id) ON DELETE SET NULL,
    mapping_id      uuid REFERENCES schema_mappings(id) ON DELETE RESTRICT,
    status          version_status NOT NULL DEFAULT 'STAGED',
    release_period  text,
    release_note    text,
    publish_at      timestamptz,
    checksum        char(64) NOT NULL CHECK (checksum ~ '^[0-9a-f]{64}$'),
    row_count       integer NOT NULL CHECK (row_count >= 0),
    summary         jsonb NOT NULL DEFAULT '{}'::jsonb,
    raw_snapshot    jsonb,
    approved_by     text,
    rolled_back_by  text,
    rollback_reason text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (dataset_id, version_no),
    CHECK (status NOT IN ('PUBLISHED', 'SCHEDULED') OR publish_at IS NOT NULL)
);
CREATE INDEX idx_versions_active
    ON dataset_versions (dataset_id, publish_at DESC, version_no DESC)
    WHERE status IN ('PUBLISHED', 'SCHEDULED');
CREATE INDEX idx_versions_raw_gin ON dataset_versions USING gin (raw_snapshot jsonb_path_ops);

CREATE TABLE observations (
    id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    dataset_version_id    uuid NOT NULL REFERENCES dataset_versions(id) ON DELETE CASCADE,
    region_code           text NOT NULL CHECK (region_code ~ '^[0-9]{4,10}$'),
    period_year           smallint NOT NULL CHECK (period_year BETWEEN 1990 AND 2100),
    period_quarter        smallint NOT NULL CHECK (period_quarter BETWEEN 0 AND 4),
    price_basis           price_basis NOT NULL,
    classification_scheme text NOT NULL,
    classification_code   text NOT NULL,
    measure               text NOT NULL CHECK (length(trim(measure)) > 0),
    value                 numeric(20,4),
    figure_status         figure_status NOT NULL DEFAULT 'tetap',
    is_derived            boolean NOT NULL DEFAULT false,
    dimensions            jsonb NOT NULL DEFAULT '{}'::jsonb,
    attributes            jsonb NOT NULL DEFAULT '{}'::jsonb,
    FOREIGN KEY (classification_scheme, classification_code)
        REFERENCES classifications(scheme, code) ON UPDATE CASCADE ON DELETE RESTRICT,
    UNIQUE (dataset_version_id, region_code, period_year, period_quarter,
            price_basis, classification_code, measure, dimensions)
);
CREATE INDEX idx_obs_query
    ON observations (dataset_version_id, measure, price_basis, period_year, period_quarter);
CREATE INDEX idx_obs_class ON observations (dataset_version_id, classification_code);
CREATE INDEX idx_obs_dimensions_gin ON observations USING gin (dimensions jsonb_path_ops);

CREATE TABLE dataset_version_archives (
    dataset_version_id uuid PRIMARY KEY REFERENCES dataset_versions(id) ON DELETE CASCADE,
    payload_gzip       bytea NOT NULL CHECK (octet_length(payload_gzip) > 0),
    archived_at        timestamptz NOT NULL DEFAULT now()
);

-- ---------- Konten Publik ----------
CREATE TABLE glossary_terms (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug          text UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9-]{2,64}$'),
    term          text NOT NULL,
    definition_md text NOT NULL,
    related_terms text[] NOT NULL DEFAULT '{}',
    is_published  boolean NOT NULL DEFAULT true,
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_glossary_trgm ON glossary_terms USING gin (term gin_trgm_ops);

-- ---------- Views Publik ----------
CREATE VIEW v_active_versions AS
SELECT DISTINCT ON (dv.dataset_id)
       dv.dataset_id,
       dv.id AS version_id,
       dv.version_no,
       dv.publish_at,
       dv.checksum,
       dv.release_period,
       dv.release_note,
       dv.summary
FROM dataset_versions dv
JOIN datasets d ON d.id = dv.dataset_id
WHERE d.visibility = 'public'
  AND dv.status IN ('PUBLISHED', 'SCHEDULED')
  AND dv.publish_at <= now()
ORDER BY dv.dataset_id, dv.publish_at DESC, dv.version_no DESC;

CREATE VIEW v_public_observations AS
SELECT d.slug,
       av.version_no,
       o.region_code,
       o.period_year,
       o.period_quarter,
       o.price_basis,
       o.classification_scheme,
       o.classification_code,
       o.measure,
       o.value,
       o.figure_status,
       o.is_derived,
       o.dimensions
FROM v_active_versions av
JOIN datasets d     ON d.id = av.dataset_id
JOIN observations o ON o.dataset_version_id = av.version_id;

-- +goose Down
DROP VIEW IF EXISTS v_public_observations;
DROP VIEW IF EXISTS v_active_versions;
DROP TABLE IF EXISTS glossary_terms;
DROP TABLE IF EXISTS dataset_version_archives;
DROP TABLE IF EXISTS observations;
DROP TABLE IF EXISTS dataset_versions;
DROP TABLE IF EXISTS sync_run_issues;
DROP TABLE IF EXISTS sync_runs;
DROP TABLE IF EXISTS schema_mappings;
DROP TABLE IF EXISTS dataset_sources;
DROP TABLE IF EXISTS datasets;
DROP TABLE IF EXISTS classifications;
DROP TABLE IF EXISTS webhook_nonces;
DROP TABLE IF EXISTS data_sources;
DROP TABLE IF EXISTS audit_logs;
DROP TYPE IF EXISTS figure_status;
DROP TYPE IF EXISTS price_basis;
DROP TYPE IF EXISTS issue_severity;
DROP TYPE IF EXISTS sync_status;
DROP TYPE IF EXISTS sync_trigger;
DROP TYPE IF EXISTS version_status;
DROP TYPE IF EXISTS dataset_visibility;
DROP TYPE IF EXISTS publish_mode;
DROP TYPE IF EXISTS source_type;
