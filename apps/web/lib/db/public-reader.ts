import { neon } from '@neondatabase/serverless';

import type {
  ClassificationItem,
  ClassificationScheme,
  DataBundleResponse,
  DatasetSummary,
  FigureStatus,
  GlossaryItem,
  ObservationItem,
  PriceBasis,
  SparklineSummary,
} from '@/lib/api/client';
import type { DomainCategorySlug, IndicatorVisualType } from '@/lib/content/domains';
import { formatPeriodLabel } from '@/lib/format/number';

const PUBLIC_CACHE_TTL_MS = 300_000;
const MAX_CACHED_BUNDLES = 16;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Cache memori isolate hanya menyimpan objek data JSON hasil resolve (tanpa berbagi Promise I/O
 * lintas-request karena runtime Cloudflare Workers melarang I/O lintas konteks request).
 */
let datasetsCache: CacheEntry<DatasetSummary[]> | null = null;
let glossaryCache: CacheEntry<GlossaryItem[]> | null = null;
const bundleCache = new Map<string, CacheEntry<DataBundleResponse | null>>();

/** Mengosongkan cache memori isolate (dipanggil oleh /api/revalidate setelah publikasi/rollback). */
export function clearPublicReaderCache(): void {
  datasetsCache = null;
  glossaryCache = null;
  bundleCache.clear();
}

function getPublicSqlClient() {
  const dbUrl = (process.env.DATABASE_URL_PUBLIC ?? '').trim();
  if (!dbUrl) {
    return null;
  }
  return neon(dbUrl);
}

interface ActiveVersionRow {
  slug: string;
  title: string;
  description: string | null;
  classification_scheme: string;
  unit: string;
  base_year: number | null;
  category: string | null;
  source_tab: string | null;
  indicator_type: string | null;
  is_featured: boolean | null;
  plain_summary: string | null;
  sparkline_summary: SparklineSummary | null;
  version_id: string;
  version_no: number;
  release_period: string | null;
  release_note: string | null;
  publish_at: string;
  checksum: string;
}

function mapDatasetRow(row: ActiveVersionRow): DatasetSummary {
  return {
    slug: row.slug,
    title: row.title,
    description: row.description,
    classification_scheme: row.classification_scheme as ClassificationScheme,
    unit: row.unit,
    base_year: row.base_year,
    category: (row.category as DomainCategorySlug | null) ?? 'ekonomi-pdrb',
    source_tab: row.source_tab ?? 'PDRB',
    indicator_type: (row.indicator_type as IndicatorVisualType | null) ?? 'nominal',
    is_featured: Boolean(row.is_featured),
    plain_summary: row.plain_summary ?? row.description,
    sparkline_summary:
      row.sparkline_summary && typeof row.sparkline_summary === 'object'
        ? row.sparkline_summary
        : null,
    version_no: Number(row.version_no),
    release_period: row.release_period,
    release_note: row.release_note,
    publish_at: new Date(row.publish_at).toISOString(),
    checksum: row.checksum,
  };
}

/** Membaca daftar dataset publik aktif langsung dari view v_active_versions (sinergi_public_reader). */
export async function queryPublicDatasetsFromNeon(): Promise<DatasetSummary[]> {
  const sql = getPublicSqlClient();
  if (!sql) {
    return [];
  }
  const now = Date.now();
  if (datasetsCache && now < datasetsCache.expiresAt) {
    return datasetsCache.value;
  }

  try {
    const rows = (await sql`
      SELECT
        d.slug,
        d.title,
        d.description,
        d.classification_scheme,
        d.unit,
        d.base_year,
        d.category,
        d.source_tab,
        d.indicator_type,
        d.is_featured,
        d.plain_summary,
        d.sparkline_summary,
        av.version_id,
        av.version_no,
        av.release_period,
        av.release_note,
        av.publish_at,
        av.checksum
      FROM v_active_versions av
      JOIN datasets d ON d.id = av.dataset_id
      ORDER BY d.is_featured DESC, d.sort_order ASC, d.slug ASC
    `) as ActiveVersionRow[];
    const mapped = rows.map(mapDatasetRow);
    datasetsCache = { value: mapped, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
    return mapped;
  } catch {
    return datasetsCache?.value ?? [];
  }
}

/** Membaca satu Data Bundle publik aktif (hanya dari v_active_versions & v_public_observations). */
export async function queryPublicDatasetBundleFromNeon(
  slug: string,
): Promise<DataBundleResponse | null> {
  const sql = getPublicSqlClient();
  if (!sql) {
    return null;
  }
  const now = Date.now();
  const cached = bundleCache.get(slug);
  if (cached && now < cached.expiresAt) {
    return cached.value;
  }

  try {
    const dsRows = (await sql`
      SELECT
        d.slug,
        d.title,
        d.description,
        d.classification_scheme,
        d.unit,
        d.base_year,
        d.category,
        d.source_tab,
        d.indicator_type,
        d.is_featured,
        d.plain_summary,
        d.sparkline_summary,
        av.version_id,
        av.version_no,
        av.release_period,
        av.release_note,
        av.publish_at,
        av.checksum
      FROM v_active_versions av
      JOIN datasets d ON d.id = av.dataset_id
      WHERE d.slug = ${slug}
      LIMIT 1
    `) as ActiveVersionRow[];

    const active = dsRows[0];
    if (!active) {
      if (bundleCache.size >= MAX_CACHED_BUNDLES) {
        const oldestKey = bundleCache.keys().next().value;
        if (oldestKey !== undefined) {
          bundleCache.delete(oldestKey);
        }
      }
      bundleCache.set(slug, { value: null, expiresAt: Date.now() + 30_000 });
      return null;
    }

    const [clsRows, obsRows] = await Promise.all([
      sql`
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
        WHERE scheme = ${active.classification_scheme}
        ORDER BY sort_order ASC, code ASC
      `,
      sql`
        SELECT
          region_code,
          period_year,
          period_quarter,
          price_basis,
          classification_code,
          measure,
          value,
          figure_status,
          is_derived
        FROM v_public_observations
        WHERE slug = ${slug}
          AND value IS NOT NULL
        ORDER BY period_year ASC, period_quarter ASC, classification_code ASC
      `,
    ]);

    const classifications: ClassificationItem[] = (
      clsRows as {
        scheme: string;
        code: string;
        parent_code: string | null;
        name: string;
        short_name: string | null;
        level: number;
        sort_order: number;
        allow_negative: boolean;
      }[]
    ).map((c) => ({
      scheme: c.scheme as ClassificationScheme,
      code: c.code,
      parent_code: c.parent_code,
      name: c.name,
      short_name: c.short_name,
      level: Number(c.level),
      sort_order: Number(c.sort_order),
      allow_negative: Boolean(c.allow_negative),
    }));

    const observations: ObservationItem[] = (
      obsRows as {
        region_code: string;
        period_year: number;
        period_quarter: number;
        price_basis: string;
        classification_code: string;
        measure: string;
        value: string | number | null;
        figure_status: string;
        is_derived: boolean;
      }[]
    )
      .map((o) => {
        const numVal = o.value === null ? null : Number(o.value);
        return {
          region_code: o.region_code,
          period_year: Number(o.period_year),
          period_quarter: Number(o.period_quarter),
          price_basis: o.price_basis as PriceBasis,
          classification_code: o.classification_code,
          measure: o.measure,
          value: numVal !== null && Number.isFinite(numVal) ? numVal : null,
          figure_status: o.figure_status as FigureStatus,
          is_derived: Boolean(o.is_derived),
        };
      })
      .filter((o) => o.value !== null);

    const periodMap = new Map<string, { year: number; quarter: number; label: string }>();
    for (const o of observations) {
      const key = `${o.period_year}-${o.period_quarter}`;
      if (!periodMap.has(key)) {
        periodMap.set(key, {
          year: o.period_year,
          quarter: o.period_quarter,
          label: formatPeriodLabel(o.period_year, o.period_quarter),
        });
      }
    }

    const available_periods = Array.from(periodMap.values()).sort((a, b) =>
      a.year !== b.year ? a.year - b.year : a.quarter - b.quarter,
    );

    const bundle: DataBundleResponse = {
      dataset: mapDatasetRow(active),
      available_periods,
      classifications,
      observations,
    };
    if (bundleCache.size >= MAX_CACHED_BUNDLES) {
      const oldestKey = bundleCache.keys().next().value;
      if (oldestKey !== undefined) {
        bundleCache.delete(oldestKey);
      }
    }
    bundleCache.set(slug, { value: bundle, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS });
    return bundle;
  } catch {
    return cached?.value ?? null;
  }
}

/** Membaca glosarium terpublikasi dari Neon (atau array kosong bila belum terisi). */
export async function queryPublicGlossaryFromNeon(): Promise<GlossaryItem[]> {
  const sql = getPublicSqlClient();
  if (!sql) {
    return [];
  }
  const now = Date.now();
  if (glossaryCache && now < glossaryCache.expiresAt) {
    return glossaryCache.value;
  }

  try {
    const rows = (await sql`
      SELECT slug, term, definition_md, related_terms
      FROM glossary_terms
      WHERE is_published = true
      ORDER BY term ASC
    `) as {
      slug: string;
      term: string;
      definition_md: string;
      related_terms: string[] | null;
    }[];
    const mapped = rows.map((r) => ({
      slug: r.slug,
      term: r.term,
      definition_md: r.definition_md,
      related_terms: Array.isArray(r.related_terms) ? r.related_terms : [],
    }));
    glossaryCache = { value: mapped, expiresAt: Date.now() + PUBLIC_CACHE_TTL_MS };
    return mapped;
  } catch {
    return glossaryCache?.value ?? [];
  }
}
