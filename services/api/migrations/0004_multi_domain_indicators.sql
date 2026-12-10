-- +goose Up
-- ============================================================================
-- SINERGI — Migrasi Multi-Bidang Indikator (ADR-14, Gelombang 1 & 2)
-- Memperluas tabel datasets agar mendukung 6 bidang tematik lintas seluruh tab
-- spreadsheet (Ekonomi/PDRB, Kemiskinan/Naker, Pendidikan/Kesehatan,
-- Kependudukan/Gender, Pertanian/Pangan, Infrastruktur/Polkam) tanpa merusak
-- dataset PDRB yang sudah live.
-- ============================================================================

ALTER TABLE datasets
    ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'ekonomi-pdrb'
        CHECK (category IN (
            'ekonomi-pdrb',
            'kemiskinan-naker',
            'pendidikan-kesehatan',
            'kependudukan-gender',
            'pertanian-pangan',
            'infrastruktur-polkam'
        )),
    ADD COLUMN IF NOT EXISTS source_tab text NOT NULL DEFAULT 'PDRB',
    ADD COLUMN IF NOT EXISTS indicator_type text NOT NULL DEFAULT 'nominal'
        CHECK (indicator_type IN (
            'nominal',
            'real',
            'percent',
            'growth',
            'index',
            'ratio',
            'count',
            'multi_pdrb'
        )),
    ADD COLUMN IF NOT EXISTS is_featured boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS plain_summary text,
    ADD COLUMN IF NOT EXISTS sparkline_summary jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_datasets_category_sort
    ON datasets (category, is_featured DESC, sort_order ASC, slug ASC)
    WHERE visibility = 'public';

-- Perbarui metadata dataset PDRB 24 Kab/Kota yang sudah live
UPDATE datasets
SET category       = 'ekonomi-pdrb',
    source_tab     = 'PDRB',
    indicator_type = 'multi_pdrb',
    is_featured    = true,
    plain_summary  = 'Enam indikator inti Produk Domestik Regional Bruto (ADHB, ADHK, Distribusi, YoY, Indeks Implisit, dan Laju Implisit) untuk 24 Kabupaten/Kota Sulawesi Selatan.'
WHERE slug = 'pdrb-kabkota-sulsel';

-- Perluas hak baca kolom publik pada sinergi_public_reader
-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sinergi_public_reader') THEN
        GRANT SELECT (
            category,
            source_tab,
            indicator_type,
            is_featured,
            plain_summary,
            sparkline_summary
        ) ON datasets TO sinergi_public_reader;
    END IF;
END
$$;
-- +goose StatementEnd

-- +goose Down
DROP INDEX IF EXISTS idx_datasets_category_sort;
ALTER TABLE datasets
    DROP COLUMN IF EXISTS sparkline_summary,
    DROP COLUMN IF EXISTS plain_summary,
    DROP COLUMN IF EXISTS is_featured,
    DROP COLUMN IF EXISTS indicator_type,
    DROP COLUMN IF EXISTS source_tab,
    DROP COLUMN IF EXISTS category;
