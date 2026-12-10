import createClient from 'openapi-fetch';

import type { DomainCategorySlug, IndicatorVisualType } from '@/lib/content/domains';
import type { components, paths } from './schema';

export interface SparklinePoint {
  year: number;
  value: number;
}

export interface SparklineSummary {
  latest_year?: number;
  latest_value?: number;
  prev_year?: number;
  prev_value?: number;
  delta?: number;
  delta_percent?: number;
  min_year?: number;
  max_year?: number;
  year_count?: number;
  entity_count?: number;
  series?: SparklinePoint[];
}

export type DatasetSummary = Omit<
  components['schemas']['DatasetSummary'],
  'category' | 'indicator_type' | 'sparkline_summary'
> & {
  category?: DomainCategorySlug;
  source_tab?: string;
  indicator_type?: IndicatorVisualType;
  is_featured?: boolean;
  plain_summary?: string | null;
  sparkline_summary?: SparklineSummary | null;
};
export type ClassificationItem = components['schemas']['ClassificationItem'];
export type ObservationItem = components['schemas']['ObservationItem'];
export type DataBundleResponse = Omit<components['schemas']['DataBundleResponse'], 'dataset'> & {
  dataset: DatasetSummary;
};
export type PublicSummaryResponse = components['schemas']['PublicSummaryResponse'];
export type GlossaryItem = components['schemas']['GlossaryItem'];
export type ProblemDetails = components['schemas']['ProblemDetails'];
export type PriceBasis = components['schemas']['PriceBasis'];
export type ClassificationScheme = components['schemas']['ClassificationScheme'];
export type FigureStatus = components['schemas']['FigureStatus'];

export type ObservationsListResponse =
  paths['/api/v1/public/datasets/{slug}/observations']['get']['responses']['200']['content']['application/json'];

export type SearchResponse =
  paths['/api/v1/public/search']['get']['responses']['200']['content']['application/json'];

export class ApiProblemError extends Error {
  readonly status: number;
  readonly errorCode: string;
  readonly problem: ProblemDetails | null;

  constructor(status: number, message: string, problem: ProblemDetails | null = null) {
    super(message);
    this.name = 'ApiProblemError';
    this.status = status;
    this.errorCode = problem?.error_code ?? `HTTP_${status}`;
    this.problem = problem;
  }
}

export function resolveApiBaseUrl(explicitBaseUrl?: string): string {
  const raw = explicitBaseUrl ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
  return raw.replace(/\/+$/, '');
}

/** Membuat klien HTTP typed berbasis openapi-fetch yang sinkron dengan services/api/openapi.yaml. */
export function createSinergiApiClient(baseUrl?: string, customFetch?: typeof fetch) {
  const options: Parameters<typeof createClient<paths>>[0] = {
    baseUrl: resolveApiBaseUrl(baseUrl),
  };
  if (customFetch) {
    options.fetch = customFetch;
  }
  return createClient<paths>(options);
}

export type SinergiApiClient = ReturnType<typeof createSinergiApiClient>;

export const defaultApiClient = createSinergiApiClient();

function toApiProblemError(
  status: number,
  errorPayload: unknown,
  fallback: string,
): ApiProblemError {
  if (errorPayload && typeof errorPayload === 'object') {
    const candidate = errorPayload as Partial<ProblemDetails>;
    const detail =
      typeof candidate.detail === 'string' && candidate.detail.length > 0
        ? candidate.detail
        : fallback;
    return new ApiProblemError(status, detail, {
      type: candidate.type ?? 'about:blank',
      title: candidate.title ?? 'Error',
      status: candidate.status ?? status,
      detail,
      instance: candidate.instance ?? '',
      ...(candidate.error_code ? { error_code: candidate.error_code } : {}),
      ...(candidate.request_id ? { request_id: candidate.request_id } : {}),
    });
  }
  return new ApiProblemError(status, fallback, null);
}

export async function fetchPublicSummary(
  client: SinergiApiClient = defaultApiClient,
  signal?: AbortSignal,
): Promise<PublicSummaryResponse> {
  const res = await client.GET('/api/v1/public/summary', {
    ...(signal ? { signal } : {}),
  });
  if (!res.data) {
    const status = (res.response as Response).status;
    throw toApiProblemError(status, res.error, 'Gagal memuat ringkasan indikator makro.');
  }
  return res.data;
}

export async function fetchPublicDatasets(
  client: SinergiApiClient = defaultApiClient,
  signal?: AbortSignal,
): Promise<DatasetSummary[]> {
  const res = await client.GET('/api/v1/public/datasets', {
    ...(signal ? { signal } : {}),
  });
  if (!res.data) {
    const status = (res.response as Response).status;
    throw toApiProblemError(status, res.error, 'Gagal memuat daftar katalog dataset publik.');
  }
  return res.data.items;
}

export async function fetchDatasetClassifications(
  slug: string,
  client: SinergiApiClient = defaultApiClient,
  signal?: AbortSignal,
): Promise<ClassificationItem[]> {
  const res = await client.GET('/api/v1/public/datasets/{slug}/classifications', {
    params: { path: { slug } },
    ...(signal ? { signal } : {}),
  });
  if (!res.data) {
    const status = (res.response as Response).status;
    throw toApiProblemError(status, res.error, 'Gagal memuat hierarki klasifikasi dataset.');
  }
  return res.data.items;
}

export interface ObservationFilterParams {
  region_code?: string;
  price_basis?: PriceBasis;
  measure?: string;
  year?: number;
  quarter?: number;
  limit?: number;
  offset?: number;
}

export async function fetchDatasetObservations(
  slug: string,
  query: ObservationFilterParams = {},
  client: SinergiApiClient = defaultApiClient,
  signal?: AbortSignal,
): Promise<ObservationsListResponse> {
  const res = await client.GET('/api/v1/public/datasets/{slug}/observations', {
    params: {
      path: { slug },
      query,
    },
    ...(signal ? { signal } : {}),
  });
  if (!res.data) {
    const status = (res.response as Response).status;
    throw toApiProblemError(status, res.error, 'Gagal memuat observasi dataset.');
  }
  return res.data;
}

export async function fetchGlossary(
  client: SinergiApiClient = defaultApiClient,
  signal?: AbortSignal,
): Promise<GlossaryItem[]> {
  const res = await client.GET('/api/v1/public/glossary', {
    ...(signal ? { signal } : {}),
  });
  if (!res.data) {
    const status = (res.response as Response).status;
    throw toApiProblemError(status, res.error, 'Gagal memuat glosarium statistik.');
  }
  return res.data.items;
}

export async function fetchPublicSearch(
  q: string,
  client: SinergiApiClient = defaultApiClient,
  signal?: AbortSignal,
): Promise<SearchResponse> {
  const res = await client.GET('/api/v1/public/search', {
    params: { query: { q } },
    ...(signal ? { signal } : {}),
  });
  if (!res.data) {
    const status = (res.response as Response).status;
    throw toApiProblemError(status, res.error, 'Gagal melakukan pencarian publik.');
  }
  return res.data;
}
