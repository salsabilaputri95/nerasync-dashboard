import { describe, expect, it } from 'vitest';

import {
  createSinergiApiClient,
  type DataBundleResponse,
  type ObservationItem,
} from '@/lib/api/client';
import { buildHierarchicalTableRows } from '@/lib/export/csv';
import { fetchDatasetBundleWithFallback } from './bundle-fetcher';
import { DEFAULT_DATASET_FILTER } from './filter-parsers';
import {
  resolveActivePeriod,
  resolveEffectiveRegion,
  resolveTotalClassificationCode,
  selectAvailablePeriods,
  selectComboSeries,
  selectHorizontalRankItems,
  selectKpiSnapshot,
  selectSixIndicatorOverview,
  selectStackedShareData,
  selectTreemapNodes,
  selectWaterfallItems,
} from './selectors';

const sampleBundle: DataBundleResponse = {
  dataset: {
    slug: 'pdrb-lu',
    title: 'PDRB Lapangan Usaha',
    description: 'Data sintetis uji F4.2',
    classification_scheme: 'PDRB_LU',
    unit: 'Miliar Rupiah',
    base_year: 2010,
    version_no: 1,
    release_period: '2025-TW2',
    release_note: null,
    publish_at: '2026-05-01T03:00:00Z',
    checksum: 'abc123def456',
  },
  available_periods: [
    { year: 2024, quarter: 0, label: '2024' },
    { year: 2025, quarter: 0, label: '2025' },
  ],
  classifications: [
    {
      scheme: 'PDRB_LU',
      code: 'TOTAL',
      parent_code: null,
      name: 'PDRB Total',
      short_name: 'Total',
      level: 0,
      sort_order: 0,
      allow_negative: false,
    },
    {
      scheme: 'PDRB_LU',
      code: 'A',
      parent_code: null,
      name: 'Pertanian, Kehutanan, dan Perikanan',
      short_name: 'Pertanian',
      level: 1,
      sort_order: 1,
      allow_negative: false,
    },
    {
      scheme: 'PDRB_LU',
      code: 'C',
      parent_code: null,
      name: 'Industri Pengolahan',
      short_name: 'Industri',
      level: 1,
      sort_order: 2,
      allow_negative: false,
    },
    {
      scheme: 'PDRB_LU',
      code: 'C.10',
      parent_code: 'C',
      name: 'Industri Makanan dan Minuman',
      short_name: 'Makanan & Minuman',
      level: 2,
      sort_order: 3,
      allow_negative: false,
    },
    {
      scheme: 'PDRB_LU',
      code: 'G',
      parent_code: null,
      name: 'Perdagangan Besar dan Eceran',
      short_name: 'Perdagangan',
      level: 1,
      sort_order: 4,
      allow_negative: false,
    },
  ],
  observations: [
    // Tahun 2024 & 2025 berisi data; tahun 2026 bernilai null (harus di-skip!)
    {
      region_code: '7300',
      period_year: 2024,
      period_quarter: 0,
      price_basis: 'ADHK',
      classification_code: 'TOTAL',
      measure: 'nilai',
      value: 300,
      figure_status: 'tetap',
      is_derived: false,
    },
    {
      region_code: '7300',
      period_year: 2024,
      period_quarter: 0,
      price_basis: 'ADHK',
      classification_code: 'TOTAL',
      measure: 'yoy',
      value: 4.8,
      figure_status: 'tetap',
      is_derived: true,
    },
    {
      region_code: '7300',
      period_year: 2025,
      period_quarter: 0,
      price_basis: 'ADHK',
      classification_code: 'TOTAL',
      measure: 'nilai',
      value: 318,
      figure_status: 'sementara',
      is_derived: false,
    },
    {
      region_code: '7300',
      period_year: 2025,
      period_quarter: 0,
      price_basis: 'ADHK',
      classification_code: 'TOTAL',
      measure: 'yoy',
      value: 6.0,
      figure_status: 'sementara',
      is_derived: true,
    },
    {
      region_code: '7300',
      period_year: 2025,
      period_quarter: 0,
      price_basis: 'ADHK',
      classification_code: 'A',
      measure: 'nilai',
      value: 120,
      figure_status: 'sementara',
      is_derived: false,
    },
    {
      region_code: '7300',
      period_year: 2025,
      period_quarter: 0,
      price_basis: 'ADHK',
      classification_code: 'C',
      measure: 'nilai',
      value: 140,
      figure_status: 'sementara',
      is_derived: false,
    },
    {
      region_code: '7300',
      period_year: 2025,
      period_quarter: 0,
      price_basis: 'ADHK',
      classification_code: 'C.10',
      measure: 'nilai',
      value: 95,
      figure_status: 'sementara',
      is_derived: false,
    },
    {
      region_code: '7300',
      period_year: 2025,
      period_quarter: 0,
      price_basis: 'ADHK',
      classification_code: 'G',
      measure: 'nilai',
      value: 58,
      figure_status: 'sementara',
      is_derived: false,
    },
    {
      region_code: '7300',
      period_year: 2025,
      period_quarter: 0,
      price_basis: 'ADHK',
      classification_code: 'A',
      measure: 'sumber_pertumbuhan',
      value: 2.1,
      figure_status: 'sementara',
      is_derived: true,
    },
    {
      region_code: '7300',
      period_year: 2025,
      period_quarter: 0,
      price_basis: 'ADHK',
      classification_code: 'C',
      measure: 'sumber_pertumbuhan',
      value: 4.3,
      figure_status: 'sementara',
      is_derived: true,
    },
    {
      region_code: '7300',
      period_year: 2025,
      period_quarter: 0,
      price_basis: 'ADHK',
      classification_code: 'G',
      measure: 'sumber_pertumbuhan',
      value: -0.4,
      figure_status: 'sementara',
      is_derived: true,
    },
    {
      region_code: '7300',
      period_year: 2026,
      period_quarter: 0,
      price_basis: 'ADHK',
      classification_code: 'TOTAL',
      measure: 'nilai',
      value: null,
      figure_status: 'sangat_sementara',
      is_derived: false,
    },
  ],
};

describe('Dataset selectors & Skip Empty Periods', () => {
  it('excludes empty years/periods (null values) from available periods and combo series', () => {
    const periods = selectAvailablePeriods(sampleBundle.observations, '7300');
    expect(periods.map((p) => p.label)).toEqual(['2024', '2025']);

    const combo = selectComboSeries(sampleBundle, DEFAULT_DATASET_FILTER);
    expect(combo.map((pt) => pt.period.label)).toEqual(['2024', '2025']);
    expect(combo[1]?.value).toBe(318);
    expect(combo[1]?.growth).toBe(6.0);
  });

  it('builds treemap root, drill-down children, waterfall, stacked 100%, ranking, and KPI snapshot', () => {
    const periods = selectAvailablePeriods(sampleBundle.observations, '7300');
    const active = resolveActivePeriod(periods, null, null);
    expect(active?.label).toBe('2025');

    const rootTree = selectTreemapNodes(sampleBundle, DEFAULT_DATASET_FILTER, active);
    expect(rootTree[0]?.code).toBe('C');
    expect(rootTree[0]?.hasChildren).toBe(true);

    const childTree = selectTreemapNodes(
      sampleBundle,
      { ...DEFAULT_DATASET_FILTER, parent: 'C' },
      active,
    );
    expect(childTree).toHaveLength(1);
    expect(childTree[0]?.code).toBe('C.10');

    const waterfall = selectWaterfallItems(sampleBundle, DEFAULT_DATASET_FILTER, active);
    expect(waterfall[waterfall.length - 1]?.isTotal).toBe(true);
    expect(waterfall[waterfall.length - 1]?.value).toBeCloseTo(6.0, 2);

    const stacked = selectStackedShareData(sampleBundle, DEFAULT_DATASET_FILTER);
    expect(stacked.periods.map((p) => p.label)).toEqual(['2025']);
    const sum2025 = stacked.series.reduce((acc, s) => acc + (s.values[0] ?? 0), 0);
    expect(sum2025).toBeCloseTo(100, 0);

    const ranked = selectHorizontalRankItems(sampleBundle, DEFAULT_DATASET_FILTER, active);
    expect(ranked.map((r) => r.code)).toEqual(['C', 'A', 'G']);

    const kpi = selectKpiSnapshot(sampleBundle, DEFAULT_DATASET_FILTER, active);
    expect(kpi.totalValue).toBe(318);
    expect(kpi.yoyGrowth).toBe(6.0);
    expect(kpi.topSector?.code).toBe('C');
    expect(kpi.figureStatus).toBe('sementara');
  });

  it('runs local filtering on 5,000 observations well within <= 300 ms budget', () => {
    const largeObs: ObservationItem[] = [];
    for (let i = 0; i < 5000; i++) {
      largeObs.push({
        region_code: '7300',
        period_year: 2015 + (i % 11),
        period_quarter: (i % 4) + 1,
        price_basis: 'ADHK',
        classification_code: i % 3 === 0 ? 'A' : i % 3 === 1 ? 'C' : 'G',
        measure: 'nilai',
        value: 100 + (i % 50),
        figure_status: 'tetap',
        is_derived: false,
      });
    }
    const bigBundle: DataBundleResponse = { ...sampleBundle, observations: largeObs };
    const start = performance.now();
    const periods = selectAvailablePeriods(bigBundle.observations, '7300');
    const active = resolveActivePeriod(periods, 2025, 4);
    selectTreemapNodes(bigBundle, DEFAULT_DATASET_FILTER, active);
    selectStackedShareData(bigBundle, DEFAULT_DATASET_FILTER);
    selectHorizontalRankItems(bigBundle, DEFAULT_DATASET_FILTER, active);
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(300);
  });

  it('supports PDRB_KABKOTA scheme with 7300 root and level-1 regencies across all selectors & table', () => {
    const kabkotaBundle: DataBundleResponse = {
      dataset: {
        slug: 'pdrb-kabkota-sulsel',
        title: 'PDRB 24 Kabupaten/Kota Sulawesi Selatan',
        description: 'Uji skema PDRB_KABKOTA',
        classification_scheme: 'PDRB_KABKOTA',
        unit: 'Miliar Rupiah',
        base_year: 2010,
        version_no: 1,
        release_period: '2024-2025',
        release_note: null,
        publish_at: '2026-05-01T03:00:00Z',
        checksum: '0123456789abcdef',
      },
      available_periods: [{ year: 2025, quarter: 0, label: '2025' }],
      classifications: [
        {
          scheme: 'PDRB_KABKOTA',
          code: '7300',
          parent_code: null,
          name: 'Provinsi Sulawesi Selatan',
          short_name: 'Sulawesi Selatan',
          level: 0,
          sort_order: 0,
          allow_negative: false,
        },
        {
          scheme: 'PDRB_KABKOTA',
          code: '7371',
          parent_code: '7300',
          name: 'Kota Makassar',
          short_name: 'Makassar',
          level: 1,
          sort_order: 1,
          allow_negative: false,
        },
        {
          scheme: 'PDRB_KABKOTA',
          code: '7306',
          parent_code: '7300',
          name: 'Gowa',
          short_name: 'Gowa',
          level: 1,
          sort_order: 2,
          allow_negative: false,
        },
      ],
      observations: [
        {
          region_code: '7300',
          period_year: 2025,
          period_quarter: 0,
          price_basis: 'ADHK',
          classification_code: '7300',
          measure: 'nilai',
          value: 400,
          figure_status: 'sementara',
          is_derived: false,
        },
        {
          region_code: '7300',
          period_year: 2025,
          period_quarter: 0,
          price_basis: 'ADHK',
          classification_code: '7300',
          measure: 'yoy',
          value: 5.2,
          figure_status: 'sementara',
          is_derived: true,
        },
        {
          region_code: '7371',
          period_year: 2025,
          period_quarter: 0,
          price_basis: 'ADHK',
          classification_code: '7371',
          measure: 'nilai',
          value: 250,
          figure_status: 'sementara',
          is_derived: false,
        },
        {
          region_code: '7306',
          period_year: 2025,
          period_quarter: 0,
          price_basis: 'ADHK',
          classification_code: '7306',
          measure: 'nilai',
          value: 150,
          figure_status: 'sementara',
          is_derived: false,
        },
        {
          region_code: '7371',
          period_year: 2025,
          period_quarter: 0,
          price_basis: 'IMPLISIT',
          classification_code: '7371',
          measure: 'indeks_implisit',
          value: 158.42,
          figure_status: 'sementara',
          is_derived: true,
        },
        {
          region_code: '7306',
          period_year: 2025,
          period_quarter: 0,
          price_basis: 'IMPLISIT',
          classification_code: '7306',
          measure: 'laju_implisit',
          value: 2.35,
          figure_status: 'sementara',
          is_derived: true,
        },
      ],
    };

    expect(resolveEffectiveRegion(kabkotaBundle, DEFAULT_DATASET_FILTER.region)).toBe('');
    expect(resolveTotalClassificationCode(kabkotaBundle.classifications)).toBe('7300');

    const periods = selectAvailablePeriods(
      kabkotaBundle.observations,
      resolveEffectiveRegion(kabkotaBundle, DEFAULT_DATASET_FILTER.region),
    );
    const active = resolveActivePeriod(periods, null, null);
    expect(active?.label).toBe('2025');

    const combo = selectComboSeries(kabkotaBundle, DEFAULT_DATASET_FILTER);
    expect(combo).toHaveLength(1);
    expect(combo[0]?.value).toBe(400);
    expect(combo[0]?.growth).toBe(5.2);

    const treemap = selectTreemapNodes(kabkotaBundle, DEFAULT_DATASET_FILTER, active);
    expect(treemap.map((n) => n.code)).toEqual(['7371', '7306']);

    const ranked = selectHorizontalRankItems(kabkotaBundle, DEFAULT_DATASET_FILTER, active);
    expect(ranked.map((r) => r.code)).toEqual(['7371', '7306']);

    const kpi = selectKpiSnapshot(kabkotaBundle, DEFAULT_DATASET_FILTER, active);
    expect(kpi.totalValue).toBe(400);
    expect(kpi.yoyGrowth).toBe(5.2);
    expect(kpi.topSector?.code).toBe('7371');

    const rows = buildHierarchicalTableRows(kabkotaBundle, periods, {
      region: resolveEffectiveRegion(kabkotaBundle, DEFAULT_DATASET_FILTER.region),
      basis: 'ADHK',
      measure: 'nilai',
      q: '',
    });
    expect(rows.map((r) => r.code)).toEqual(['7371', '7306', '7300']);
    expect(rows[2]?.isTotal).toBe(true);

    const implisitRank = selectHorizontalRankItems(
      kabkotaBundle,
      { ...DEFAULT_DATASET_FILTER, basis: 'IMPLISIT', measure: 'indeks_implisit' },
      active,
    );
    expect(implisitRank).toHaveLength(1);
    expect(implisitRank[0]?.value).toBeCloseTo(158.42, 2);

    const lajuImplisitRows = buildHierarchicalTableRows(kabkotaBundle, periods, {
      region: resolveEffectiveRegion(kabkotaBundle, DEFAULT_DATASET_FILTER.region),
      basis: 'IMPLISIT',
      measure: 'laju_implisit',
      q: '',
    });
    const gowaRow = lajuImplisitRows.find((r) => r.code === '7306');
    expect(gowaRow?.valuesByPeriod['2025']).toBeCloseTo(2.35, 2);
  });

  it('builds all 6 core indicators (ADHB, ADHK, Distribusi, YoY, Indeks Implisit, Laju Implisit) across all non-empty periods without fabricating across missing years', () => {
    const multiYearKabkota: DataBundleResponse = {
      dataset: {
        slug: 'pdrb-kabkota-sulsel',
        title: 'PDRB 24 Kab/Kota Sulsel',
        description: 'Uji 6 indikator',
        classification_scheme: 'PDRB_KABKOTA',
        unit: 'Miliar Rupiah',
        base_year: 2010,
        version_no: 1,
        release_period: '2019-2022',
        release_note: null,
        publish_at: '2026-05-01T03:00:00Z',
        checksum: 'abcdef012345',
      },
      available_periods: [
        { year: 2019, quarter: 0, label: '2019' },
        { year: 2021, quarter: 0, label: '2021' },
        { year: 2022, quarter: 0, label: '2022' },
      ],
      classifications: [
        {
          scheme: 'PDRB_KABKOTA',
          code: '7300',
          parent_code: null,
          name: 'Provinsi Sulawesi Selatan',
          short_name: 'Sulawesi Selatan',
          level: 0,
          sort_order: 0,
          allow_negative: false,
        },
        {
          scheme: 'PDRB_KABKOTA',
          code: '7371',
          parent_code: '7300',
          name: 'Kota Makassar',
          short_name: 'Makassar',
          level: 1,
          sort_order: 1,
          allow_negative: false,
        },
        {
          scheme: 'PDRB_KABKOTA',
          code: '7306',
          parent_code: '7300',
          name: 'Gowa',
          short_name: 'Gowa',
          level: 1,
          sort_order: 2,
          allow_negative: false,
        },
      ],
      observations: [
        // 2019 (tahun 2020 sengaja kosong!)
        {
          region_code: '7371',
          period_year: 2019,
          period_quarter: 0,
          price_basis: 'ADHB',
          classification_code: '7371',
          measure: 'nilai',
          value: 150,
          figure_status: 'tetap',
          is_derived: false,
        },
        {
          region_code: '7306',
          period_year: 2019,
          period_quarter: 0,
          price_basis: 'ADHB',
          classification_code: '7306',
          measure: 'nilai',
          value: 50,
          figure_status: 'tetap',
          is_derived: false,
        },
        {
          region_code: '7371',
          period_year: 2019,
          period_quarter: 0,
          price_basis: 'ADHK',
          classification_code: '7371',
          measure: 'nilai',
          value: 100,
          figure_status: 'tetap',
          is_derived: false,
        },
        {
          region_code: '7306',
          period_year: 2019,
          period_quarter: 0,
          price_basis: 'ADHK',
          classification_code: '7306',
          measure: 'nilai',
          value: 50,
          figure_status: 'tetap',
          is_derived: false,
        },
        // 2021
        {
          region_code: '7371',
          period_year: 2021,
          period_quarter: 0,
          price_basis: 'ADHB',
          classification_code: '7371',
          measure: 'nilai',
          value: 180,
          figure_status: 'tetap',
          is_derived: false,
        },
        {
          region_code: '7306',
          period_year: 2021,
          period_quarter: 0,
          price_basis: 'ADHB',
          classification_code: '7306',
          measure: 'nilai',
          value: 60,
          figure_status: 'tetap',
          is_derived: false,
        },
        {
          region_code: '7371',
          period_year: 2021,
          period_quarter: 0,
          price_basis: 'ADHK',
          classification_code: '7371',
          measure: 'nilai',
          value: 120,
          figure_status: 'tetap',
          is_derived: false,
        },
        {
          region_code: '7306',
          period_year: 2021,
          period_quarter: 0,
          price_basis: 'ADHK',
          classification_code: '7306',
          measure: 'nilai',
          value: 40,
          figure_status: 'tetap',
          is_derived: false,
        },
        // 2022
        {
          region_code: '7371',
          period_year: 2022,
          period_quarter: 0,
          price_basis: 'ADHB',
          classification_code: '7371',
          measure: 'nilai',
          value: 210,
          figure_status: 'tetap',
          is_derived: false,
        },
        {
          region_code: '7306',
          period_year: 2022,
          period_quarter: 0,
          price_basis: 'ADHB',
          classification_code: '7306',
          measure: 'nilai',
          value: 70,
          figure_status: 'tetap',
          is_derived: false,
        },
        {
          region_code: '7371',
          period_year: 2022,
          period_quarter: 0,
          price_basis: 'ADHK',
          classification_code: '7371',
          measure: 'nilai',
          value: 132,
          figure_status: 'tetap',
          is_derived: false,
        },
        {
          region_code: '7306',
          period_year: 2022,
          period_quarter: 0,
          price_basis: 'ADHK',
          classification_code: '7306',
          measure: 'nilai',
          value: 44,
          figure_status: 'tetap',
          is_derived: false,
        },
        {
          region_code: '7371',
          period_year: 2022,
          period_quarter: 0,
          price_basis: 'ADHB',
          classification_code: '7371',
          measure: 'distribusi',
          value: 75,
          figure_status: 'tetap',
          is_derived: true,
        },
        {
          region_code: '7306',
          period_year: 2022,
          period_quarter: 0,
          price_basis: 'ADHB',
          classification_code: '7306',
          measure: 'distribusi',
          value: 25,
          figure_status: 'tetap',
          is_derived: true,
        },
      ],
    };

    const ov = selectSixIndicatorOverview(multiYearKabkota, DEFAULT_DATASET_FILTER);
    expect(ov.selectedPeriod).toBeNull();
    expect(ov.allPeriods.map((p) => p.label)).toEqual(['2019', '2021', '2022']);
    expect(ov.adhbSeries.map((pt) => pt.value)).toEqual([200, 240, 280]);
    expect(ov.adhkSeries.map((pt) => pt.value)).toEqual([150, 160, 176]);
    // YoY hanya dihitung pada 2022 (karena 2020 kosong, 2021 tidak boleh mengarang YoY dari 2019!)
    expect(ov.yoySeries.map((pt) => pt.period.label)).toEqual(['2022']);
    expect(ov.yoySeries[0]?.value).toBeCloseTo(10.0, 2);
    // Indeks Implisit: 2021 = (240/160)*100 = 150, 2022 = (280/176)*100 = 159.09
    expect(ov.indeksImplisitSeries).toHaveLength(3);
    expect(ov.summary.indeksImplisit?.value).toBeCloseTo(159.09, 2);
    expect(ov.summary.lajuImplisit?.value).toBeCloseTo(6.06, 1);
    expect(ov.summary.distribusi?.code).toBe('7371');
  });
});

describe('fetchDatasetBundleWithFallback (> 500 KB automatic fallback)', () => {
  it('uses /bundle directly when payload is within threshold', async () => {
    const stubFetch: typeof fetch = async () =>
      new Response(JSON.stringify(sampleBundle), {
        status: 200,
        headers: { 'content-type': 'application/json', 'content-length': '2048' },
      });

    const client = createSinergiApiClient('https://api.example.test', stubFetch);
    const result = await fetchDatasetBundleWithFallback('pdrb-lu', DEFAULT_DATASET_FILTER, client);
    expect(result.mode).toBe('bundle');
    expect(result.bundle.observations.every((o) => o.value !== null)).toBe(true);
  });

  it('falls back to /observations + /classifications when bundle exceeds 500 KB threshold', async () => {
    const requestedUrls: string[] = [];
    const stubFetch: typeof fetch = async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      requestedUrls.push(url);

      if (url.endsWith('/bundle')) {
        return new Response(JSON.stringify(sampleBundle), {
          status: 200,
          headers: { 'content-type': 'application/json', 'content-length': String(600 * 1024) },
        });
      }
      if (url.includes('/classifications')) {
        return new Response(JSON.stringify({ items: sampleBundle.classifications }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/observations')) {
        return new Response(
          JSON.stringify({
            items: sampleBundle.observations.slice(0, 4),
            total: 4,
            limit: 2000,
            offset: 0,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(sampleBundle.dataset), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const client = createSinergiApiClient('https://api.example.test', stubFetch);
    const result = await fetchDatasetBundleWithFallback('pdrb-lu', DEFAULT_DATASET_FILTER, client);
    expect(result.mode).toBe('observations_fallback');
    expect(requestedUrls.some((u) => u.includes('/observations'))).toBe(true);
    expect(requestedUrls.some((u) => u.includes('/classifications'))).toBe(true);
  });
});
