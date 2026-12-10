'use client';

import { useQuery } from '@tanstack/react-query';
import { useQueryStates } from 'nuqs';
import { useMemo } from 'react';

import { fetchPublicDatasets, fetchPublicSummary, type DataBundleResponse } from '@/lib/api/client';
import { fetchDatasetBundleWithFallback } from '@/lib/query/bundle-fetcher';
import { datasetFilterParsers, type DatasetFilterState } from '@/lib/query/filter-parsers';
import {
  resolveActivePeriod,
  resolveEffectiveRegion,
  selectAvailablePeriods,
  selectComboSeries,
  selectHorizontalRankItems,
  selectKpiSnapshot,
  selectSixIndicatorOverview,
  selectStackedShareData,
  selectTreemapNodes,
  selectWaterfallItems,
} from '@/lib/query/selectors';

/** Hook URL filter state berbasis nuqs yang tersinkronisasi ke query string browser. */
export function useDatasetFilters() {
  return useQueryStates(datasetFilterParsers, {
    history: 'replace',
    shallow: true,
  });
}

/** Hook TanStack Query v5 untuk mengambil daftar dataset publik aktif (Edge cacheable). */
export function usePublicDatasetsQuery() {
  return useQuery({
    queryKey: ['public', 'datasets'],
    queryFn: ({ signal }) => fetchPublicDatasets(undefined, signal),
    staleTime: 5 * 60_000,
  });
}

/** Hook TanStack Query v5 untuk mengambil ringkasan makro Beranda. */
export function usePublicSummaryQuery() {
  return useQuery({
    queryKey: ['public', 'summary'],
    queryFn: ({ signal }) => fetchPublicSummary(undefined, signal),
    staleTime: 5 * 60_000,
  });
}

/** Hook TanStack Query v5 untuk Data Bundle + fallback otomatis /observations bila > 500 KB. */
export function useDatasetBundle(slug: string, filter: Partial<DatasetFilterState>) {
  return useQuery({
    queryKey: [
      'public',
      'dataset-bundle',
      slug,
      filter.region ?? '',
      filter.basis ?? 'ADHK',
      filter.year ?? null,
      filter.quarter ?? null,
    ],
    queryFn: ({ signal }) => fetchDatasetBundleWithFallback(slug, filter, undefined, signal),
    enabled: slug.trim().length > 0,
    staleTime: 5 * 60_000,
  });
}

/** Selektor lokal bermemoisasi (useMemo) untuk transisi filter instan <= 300 ms. */
export function useDatasetSelectors(
  bundle: DataBundleResponse | undefined,
  filter: DatasetFilterState,
) {
  const availablePeriods = useMemo(() => {
    if (!bundle) {
      return [];
    }
    const effectiveRegion = resolveEffectiveRegion(bundle, filter.region);
    return selectAvailablePeriods(bundle.observations, effectiveRegion);
  }, [bundle, filter.region]);

  const activePeriod = useMemo(
    () => resolveActivePeriod(availablePeriods, filter.year, filter.quarter),
    [availablePeriods, filter.year, filter.quarter],
  );

  const kpi = useMemo(
    () => (bundle ? selectKpiSnapshot(bundle, filter, activePeriod) : null),
    [bundle, filter, activePeriod],
  );

  const comboSeries = useMemo(
    () => (bundle ? selectComboSeries(bundle, filter) : []),
    [bundle, filter],
  );

  const treemapNodes = useMemo(
    () => (bundle ? selectTreemapNodes(bundle, filter, activePeriod) : []),
    [bundle, filter, activePeriod],
  );

  const waterfallItems = useMemo(
    () => (bundle ? selectWaterfallItems(bundle, filter, activePeriod) : []),
    [bundle, filter, activePeriod],
  );

  const stackedShare = useMemo(
    () => (bundle ? selectStackedShareData(bundle, filter) : { periods: [], series: [] }),
    [bundle, filter],
  );

  const rankedBars = useMemo(
    () => (bundle ? selectHorizontalRankItems(bundle, filter, activePeriod) : []),
    [bundle, filter, activePeriod],
  );

  const sixIndicators = useMemo(
    () => (bundle ? selectSixIndicatorOverview(bundle, filter) : null),
    [bundle, filter],
  );

  return {
    availablePeriods,
    activePeriod,
    kpi,
    comboSeries,
    treemapNodes,
    waterfallItems,
    stackedShare,
    rankedBars,
    sixIndicators,
  };
}
