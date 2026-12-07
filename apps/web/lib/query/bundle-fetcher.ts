import {
  ApiProblemError,
  defaultApiClient,
  fetchDatasetClassifications,
  fetchDatasetObservations,
  type DataBundleResponse,
  type DatasetSummary,
  type ObservationFilterParams,
  type ObservationItem,
  type SinergiApiClient,
} from '@/lib/api/client';
import { formatPeriodLabel } from '@/lib/format/number';
import type { DatasetFilterState } from './filter-parsers';

/** Ambang batas ukuran Data Bundle (500 KB) sesuai ADR-03 & PROGRESS.md F4.2. */
export const BUNDLE_FALLBACK_THRESHOLD_BYTES = 500 * 1024;

export interface DatasetBundleResult {
  bundle: DataBundleResponse;
  mode: 'bundle' | 'observations_fallback';
  byteSize: number;
}

function deriveAvailablePeriodsFromObservations(observations: ObservationItem[]) {
  const seen = new Map<string, { year: number; quarter: number; label: string }>();
  for (const obs of observations) {
    if (obs.value === null || obs.value === undefined || !Number.isFinite(obs.value)) {
      continue;
    }
    const key = `${obs.period_year}-${obs.period_quarter}`;
    if (!seen.has(key)) {
      seen.set(key, {
        year: obs.period_year,
        quarter: obs.period_quarter,
        label: formatPeriodLabel(obs.period_year, obs.period_quarter),
      });
    }
  }
  return Array.from(seen.values()).sort((a, b) =>
    a.year !== b.year ? a.year - b.year : a.quarter - b.quarter,
  );
}

function estimateByteLength(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).byteLength;
  } catch {
    return 0;
  }
}

async function fetchViaObservationsFallback(
  slug: string,
  filter: Partial<DatasetFilterState>,
  client: SinergiApiClient,
  signal?: AbortSignal,
  datasetOverride?: DatasetSummary,
): Promise<DatasetBundleResult> {
  const query: ObservationFilterParams = {
    limit: 2000,
    offset: 0,
    ...(filter.region ? { region_code: filter.region } : {}),
    ...(filter.basis ? { price_basis: filter.basis } : {}),
    ...(filter.year !== null && filter.year !== undefined ? { year: filter.year } : {}),
    ...(filter.quarter !== null && filter.quarter !== undefined ? { quarter: filter.quarter } : {}),
  };

  const [datasetMeta, classifications, obsRes] = await Promise.all([
    datasetOverride
      ? Promise.resolve(datasetOverride)
      : client
          .GET('/api/v1/public/datasets/{slug}', {
            params: { path: { slug } },
            ...(signal ? { signal } : {}),
          })
          .then(({ data, response }) => {
            if (!data) {
              throw new ApiProblemError(response.status, 'Dataset tidak ditemukan untuk publik.');
            }
            return data;
          }),
    fetchDatasetClassifications(slug, client, signal),
    fetchDatasetObservations(slug, query, client, signal),
  ]);

  const nonNullObs = obsRes.items.filter(
    (item) => item.value !== null && item.value !== undefined && Number.isFinite(item.value),
  );

  const assembled: DataBundleResponse = {
    dataset: datasetMeta,
    available_periods: deriveAvailablePeriodsFromObservations(nonNullObs),
    classifications,
    observations: nonNullObs,
  };

  return {
    bundle: assembled,
    mode: 'observations_fallback',
    byteSize: estimateByteLength(assembled),
  };
}

/**
 * Mengambil Data Bundle lengkap (/bundle) untuk filter lokal <= 300 ms.
 * Jika ukuran payload > 500 KB (Content-Length atau byte aktual) atau endpoint
 * mengembalikan 413/503, otomatis beralih (fallback) ke /observations terfilter.
 */
export async function fetchDatasetBundleWithFallback(
  slug: string,
  filter: Partial<DatasetFilterState> = {},
  client: SinergiApiClient = defaultApiClient,
  signal?: AbortSignal,
  thresholdBytes = BUNDLE_FALLBACK_THRESHOLD_BYTES,
): Promise<DatasetBundleResult> {
  const { data, error, response } = await client.GET('/api/v1/public/datasets/{slug}/bundle', {
    params: { path: { slug } },
    ...(signal ? { signal } : {}),
  });

  if (response.status === 404) {
    throw new ApiProblemError(404, 'Resource tidak ditemukan atau belum tersedia untuk publik.');
  }

  if (response.status === 413 || response.status === 503) {
    return fetchViaObservationsFallback(slug, filter, client, signal);
  }

  if (error || !data) {
    throw new ApiProblemError(response.status, 'Gagal memuat Data Bundle dataset.');
  }

  const contentLengthHeader = response.headers.get('content-length');
  const declaredBytes = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : NaN;
  const actualBytes = Number.isFinite(declaredBytes) ? declaredBytes : estimateByteLength(data);

  if (actualBytes > thresholdBytes) {
    return fetchViaObservationsFallback(slug, filter, client, signal, data.dataset);
  }

  const cleanedObs = data.observations.filter(
    (item) => item.value !== null && item.value !== undefined && Number.isFinite(item.value),
  );

  return {
    bundle: {
      ...data,
      observations: cleanedObs,
      available_periods:
        data.available_periods.length > 0
          ? data.available_periods
          : deriveAvailablePeriodsFromObservations(cleanedObs),
    },
    mode: 'bundle',
    byteSize: actualBytes,
  };
}
