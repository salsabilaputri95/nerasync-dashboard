-- +goose Up
-- ============================================================================
-- SINERGI — Isolasi Hak Akses Role PostgreSQL (ROLES_PERMISSIONS.md §3.4)
-- Aman dijalankan baik jika role dibuat di Neon Console maupun di PostgreSQL lokal.
-- ============================================================================

-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sinergi_public_reader') THEN
        REVOKE ALL ON ALL TABLES IN SCHEMA public FROM sinergi_public_reader;
        GRANT USAGE ON SCHEMA public TO sinergi_public_reader;
        GRANT SELECT ON v_active_versions, v_public_observations, classifications, glossary_terms TO sinergi_public_reader;
        GRANT SELECT (id, slug, title, description, classification_scheme, unit, base_year, visibility, metadata, sort_order, updated_at)
            ON datasets TO sinergi_public_reader;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sinergi_writer') THEN
        REVOKE ALL ON ALL TABLES IN SCHEMA public FROM sinergi_writer;
        GRANT USAGE ON SCHEMA public TO sinergi_writer;
        GRANT SELECT, INSERT, UPDATE, DELETE ON
            data_sources,
            webhook_nonces,
            classifications,
            datasets,
            dataset_sources,
            schema_mappings,
            sync_runs,
            sync_run_issues,
            dataset_versions,
            observations,
            dataset_version_archives,
            glossary_terms
            TO sinergi_writer;
        GRANT SELECT ON v_active_versions, v_public_observations TO sinergi_writer;
        -- audit_logs wajib append-only (dilarang UPDATE/DELETE/TRUNCATE)
        GRANT SELECT, INSERT ON audit_logs TO sinergi_writer;
        REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM sinergi_writer;
        GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO sinergi_writer;
    END IF;
END
$$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sinergi_public_reader') THEN
        REVOKE ALL ON ALL TABLES IN SCHEMA public FROM sinergi_public_reader;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sinergi_writer') THEN
        REVOKE ALL ON ALL TABLES IN SCHEMA public FROM sinergi_writer;
    END IF;
END
$$;
-- +goose StatementEnd
