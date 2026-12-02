-- Query baca publik — hanya mengakses view aktif & kolom publik (sinergi_public_reader).
-- Dilarang menyentuh tabel mentah observations, dataset_versions, data_sources, atau audit_logs.

-- name: ListActivePublicDatasets :many
SELECT
    d.slug,
    d.title,
    d.description,
    d.classification_scheme,
    d.unit,
    d.base_year,
    av.version_no,
    av.release_period,
    av.release_note,
    av.publish_at,
    av.checksum,
    av.summary
FROM v_active_versions av
JOIN datasets d ON d.id = av.dataset_id
WHERE d.visibility = 'public'
ORDER BY d.sort_order ASC, d.slug ASC;

-- name: GetActivePublicDatasetBySlug :one
SELECT
    d.slug,
    d.title,
    d.description,
    d.classification_scheme,
    d.unit,
    d.base_year,
    av.version_no,
    av.release_period,
    av.release_note,
    av.publish_at,
    av.checksum,
    av.summary
FROM v_active_versions av
JOIN datasets d ON d.id = av.dataset_id
WHERE d.slug = $1
  AND d.visibility = 'public'
LIMIT 1;

-- name: ListPublicClassificationsByScheme :many
SELECT
    scheme,
    code,
    parent_code,
    name,
    short_name,
    level,
    sort_order,
    allow_negative
FROM classifications
WHERE scheme = $1
  AND ($2::smallint < 0 OR level <= $2::smallint)
ORDER BY sort_order ASC, code ASC;

-- name: ListPublicObservationsBySlug :many
SELECT
    slug,
    version_no,
    region_code,
    period_year,
    period_quarter,
    price_basis,
    classification_scheme,
    classification_code,
    measure,
    value,
    figure_status,
    is_derived,
    dimensions
FROM v_public_observations
WHERE slug = $1
  AND value IS NOT NULL
ORDER BY period_year ASC, period_quarter ASC, classification_code ASC, measure ASC;

-- name: ListPublicGlossary :many
SELECT
    slug,
    term,
    definition_md,
    related_terms,
    updated_at
FROM glossary_terms
WHERE is_published = true
ORDER BY term ASC;
