import type {
  ClassificationItem,
  DataBundleResponse,
  FigureStatus,
  ObservationItem,
} from '@/lib/api/client';
import { formatPeriodLabel } from '@/lib/format/number';
import type { DatasetFilterState } from './filter-parsers';

export interface PeriodOption {
  year: number;
  quarter: number;
  label: string;
}

export interface ComboPoint {
  period: PeriodOption;
  value: number | null;
  growth: number | null;
  figureStatus: FigureStatus;
}

export interface TreemapNodeDatum {
  code: string;
  name: string;
  value: number;
  sharePercent: number;
  hasChildren: boolean;
  children?: TreemapNodeDatum[];
}

export interface WaterfallDatum {
  code: string;
  name: string;
  value: number;
  isTotal?: boolean;
}

export interface StackedShareResult {
  periods: PeriodOption[];
  series: {
    code: string;
    name: string;
    values: number[];
  }[];
}

export interface HorizontalRankDatum {
  code: string;
  name: string;
  value: number;
  figureStatus: FigureStatus;
}

export interface KpiSnapshot {
  period: PeriodOption | null;
  totalValue: number | null;
  yoyGrowth: number | null;
  qtqGrowth: number | null;
  topSector: { code: string; name: string; sharePercent: number } | null;
  figureStatus: FigureStatus;
}

export interface IndicatorSeriesPoint {
  period: PeriodOption;
  value: number;
  figureStatus: FigureStatus;
  deltaFromPrev: number | null;
}

export interface SixIndicatorSummary {
  period: PeriodOption | null;
  adhb: { value: number; deltaPercent: number | null; figureStatus: FigureStatus } | null;
  adhk: { value: number; deltaPercent: number | null; figureStatus: FigureStatus } | null;
  distribusi: { code: string; name: string; sharePercent: number } | null;
  yoy: { value: number; figureStatus: FigureStatus } | null;
  indeksImplisit: { value: number; figureStatus: FigureStatus } | null;
  lajuImplisit: { value: number; figureStatus: FigureStatus } | null;
}

export interface SixIndicatorOverview {
  allPeriods: PeriodOption[];
  selectedPeriod: PeriodOption | null;
  entityCode: string;
  entityLabel: string;
  isAggregateComputed: boolean;
  adhbSeries: IndicatorSeriesPoint[];
  adhkSeries: IndicatorSeriesPoint[];
  distribusiShare: StackedShareResult;
  distribusiEntitySeries: IndicatorSeriesPoint[];
  yoySeries: IndicatorSeriesPoint[];
  indeksImplisitSeries: IndicatorSeriesPoint[];
  lajuImplisitSeries: IndicatorSeriesPoint[];
  periodComparison: {
    adhb: HorizontalRankDatum[];
    adhk: HorizontalRankDatum[];
    distribusi: HorizontalRankDatum[];
    yoy: HorizontalRankDatum[];
    indeksImplisit: HorizontalRankDatum[];
    lajuImplisit: HorizontalRankDatum[];
  };
  summary: SixIndicatorSummary;
}

function isValidNumber(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

/**
 * Mengembalikan kode wilayah filter efektif.
 * Untuk skema PDRB_KABKOTA, setiap baris klasifikasi adalah kabupaten/kota itu sendiri
 * sehingga filter wilayah tunggal dinonaktifkan agar seluruh 24 kab/kota & total provinsi tampil.
 */
export function resolveEffectiveRegion(bundle: DataBundleResponse, region?: string): string {
  if (bundle.dataset.classification_scheme === 'PDRB_KABKOTA') {
    return '';
  }
  return region ?? '';
}

/** Menentukan kode klasifikasi agregat total (level 0, mis. TOTAL atau 7300). */
export function resolveTotalClassificationCode(
  classifications: readonly ClassificationItem[],
): string {
  const rootTotal = classifications.find((c) => c.level === 0 || c.code === 'TOTAL');
  return rootTotal?.code ?? 'TOTAL';
}

/**
 * Menyaring hanya periode yang benar-benar memiliki minimal satu observasi non-kosong
 * (Skip Empty Periods — tahun/periode kosong tidak pernah dihitung atau ditampilkan).
 */
export function selectAvailablePeriods(
  observations: readonly ObservationItem[],
  regionCode?: string,
  priceBasis?: string,
): PeriodOption[] {
  const seen = new Map<string, PeriodOption>();
  for (const obs of observations) {
    if (!isValidNumber(obs.value)) {
      continue;
    }
    if (regionCode && obs.region_code !== regionCode) {
      continue;
    }
    if (priceBasis && obs.price_basis !== priceBasis) {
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

/** Menentukan periode aktif dari filter URL, atau periode terbaru yang terisi data. */
export function resolveActivePeriod(
  periods: readonly PeriodOption[],
  year: number | null,
  quarter: number | null,
): PeriodOption | null {
  if (periods.length === 0) {
    return null;
  }
  if (year !== null) {
    const exact = periods.find(
      (p) => p.year === year && (quarter === null || p.quarter === quarter),
    );
    if (exact) {
      return exact;
    }
  }
  return periods[periods.length - 1] ?? null;
}

function buildClassificationMap(classifications: readonly ClassificationItem[]) {
  const byCode = new Map<string, ClassificationItem>();
  const childrenByParent = new Map<string, ClassificationItem[]>();
  for (const item of classifications) {
    byCode.set(item.code, item);
    const parentKey = item.parent_code ?? '';
    const existing = childrenByParent.get(parentKey);
    if (existing) {
      existing.push(item);
    } else {
      childrenByParent.set(parentKey, [item]);
    }
  }
  for (const list of childrenByParent.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order);
  }
  return { byCode, childrenByParent };
}

/** Selektor Combo Bar (nilai) + Line (laju pertumbuhan YoY/QtQ) lintas periode tersedia. */
export function selectComboSeries(
  bundle: DataBundleResponse,
  filter: DatasetFilterState,
  targetCode?: string,
  growthMeasure: 'yoy' | 'qtq' | 'ctc' = 'yoy',
): ComboPoint[] {
  const totalCode = targetCode ?? resolveTotalClassificationCode(bundle.classifications);
  const code = filter.sector || totalCode;
  const effectiveRegion = resolveEffectiveRegion(bundle, filter.region);
  const valueByPeriod = new Map<string, ObservationItem>();
  const growthByPeriod = new Map<string, ObservationItem>();

  for (const obs of bundle.observations) {
    if (!isValidNumber(obs.value)) {
      continue;
    }
    if (effectiveRegion && obs.region_code !== effectiveRegion) {
      continue;
    }
    if (obs.classification_code !== code) {
      continue;
    }
    const key = `${obs.period_year}-${obs.period_quarter}`;
    if (obs.measure === 'nilai' && obs.price_basis === filter.basis) {
      valueByPeriod.set(key, obs);
    } else if (obs.measure === growthMeasure) {
      growthByPeriod.set(key, obs);
    }
  }

  const periods = selectAvailablePeriods(bundle.observations, effectiveRegion);
  const points: ComboPoint[] = [];

  // Jika dataset belum memiliki baris agregat eksplisit (mis. sheet PDRB Kab/Kota tanpa baris 7300),
  // hitung jumlah eksak observasi level-1 per periode untuk seri nilai agar grafik tren tetap informatif.
  if (valueByPeriod.size === 0 && growthByPeriod.size === 0 && !filter.sector) {
    const level1Codes = new Set(
      bundle.classifications
        .filter((c) => c.level === 1 && c.code !== totalCode)
        .map((c) => c.code),
    );
    const sumByPeriod = new Map<string, { sum: number; status: FigureStatus }>();
    for (const obs of bundle.observations) {
      if (!isValidNumber(obs.value)) {
        continue;
      }
      if (effectiveRegion && obs.region_code !== effectiveRegion) {
        continue;
      }
      if (obs.measure !== 'nilai' || obs.price_basis !== filter.basis) {
        continue;
      }
      if (!level1Codes.has(obs.classification_code)) {
        continue;
      }
      const key = `${obs.period_year}-${obs.period_quarter}`;
      const prev = sumByPeriod.get(key);
      sumByPeriod.set(key, {
        sum: (prev?.sum ?? 0) + obs.value,
        status: prev?.status ?? obs.figure_status,
      });
    }
    for (const period of periods) {
      const agg = sumByPeriod.get(`${period.year}-${period.quarter}`);
      if (!agg) {
        continue;
      }
      points.push({
        period,
        value: Number(agg.sum.toFixed(4)),
        growth: null,
        figureStatus: agg.status,
      });
    }
    return points;
  }

  for (const period of periods) {
    const key = `${period.year}-${period.quarter}`;
    const vObs = valueByPeriod.get(key);
    const gObs = growthByPeriod.get(key);
    if (!vObs && !gObs) {
      continue;
    }
    points.push({
      period,
      value: vObs && isValidNumber(vObs.value) ? vObs.value : null,
      growth: gObs && isValidNumber(gObs.value) ? gObs.value : null,
      figureStatus: vObs?.figure_status ?? gObs?.figure_status ?? 'tetap',
    });
  }

  return points;
}

/** Selektor Treemap hierarki struktur ekonomi dengan dukungan drill-down berdasarkan parentCode. */
export function selectTreemapNodes(
  bundle: DataBundleResponse,
  filter: DatasetFilterState,
  activePeriod: PeriodOption | null,
): TreemapNodeDatum[] {
  if (!activePeriod) {
    return [];
  }

  const { byCode, childrenByParent } = buildClassificationMap(bundle.classifications);
  const effectiveRegion = resolveEffectiveRegion(bundle, filter.region);
  const totalCode = resolveTotalClassificationCode(bundle.classifications);
  const valueByCode = new Map<string, number>();

  for (const obs of bundle.observations) {
    if (!isValidNumber(obs.value) || obs.value <= 0) {
      continue;
    }
    if (effectiveRegion && obs.region_code !== effectiveRegion) {
      continue;
    }
    if (obs.price_basis !== filter.basis || obs.measure !== 'nilai') {
      continue;
    }
    if (obs.period_year !== activePeriod.year || obs.period_quarter !== activePeriod.quarter) {
      continue;
    }
    valueByCode.set(obs.classification_code, obs.value);
  }

  const parentCode = filter.parent || '';
  const candidates =
    parentCode === ''
      ? bundle.classifications.filter((c) => c.level === 1 && c.code !== totalCode)
      : (childrenByParent.get(parentCode) ?? []);

  let total = 0;
  for (const item of candidates) {
    total += valueByCode.get(item.code) ?? 0;
  }
  if (total <= 0) {
    return [];
  }

  const nodes: TreemapNodeDatum[] = [];
  for (const item of candidates) {
    const val = valueByCode.get(item.code);
    if (!isValidNumber(val) || val <= 0) {
      continue;
    }
    const subList = childrenByParent.get(item.code) ?? [];
    const childNodes: TreemapNodeDatum[] = [];
    for (const child of subList) {
      const cVal = valueByCode.get(child.code);
      if (isValidNumber(cVal) && cVal > 0) {
        childNodes.push({
          code: child.code,
          name: child.short_name ?? child.name,
          value: cVal,
          sharePercent: (cVal / total) * 100,
          hasChildren: (childrenByParent.get(child.code)?.length ?? 0) > 0,
        });
      }
    }

    const labelMeta = byCode.get(item.code);
    nodes.push({
      code: item.code,
      name: labelMeta?.short_name ?? item.name,
      value: val,
      sharePercent: (val / total) * 100,
      hasChildren: childNodes.length > 0,
      ...(childNodes.length > 0 ? { children: childNodes } : {}),
    });
  }

  return nodes.sort((a, b) => b.value - a.value);
}

/** Selektor Waterfall Sumber Pertumbuhan (mengambil kontributor utama + total agregat). */
export function selectWaterfallItems(
  bundle: DataBundleResponse,
  filter: DatasetFilterState,
  activePeriod: PeriodOption | null,
  maxItems = 6,
): WaterfallDatum[] {
  if (!activePeriod) {
    return [];
  }

  const { byCode } = buildClassificationMap(bundle.classifications);
  const effectiveRegion = resolveEffectiveRegion(bundle, filter.region);
  const totalCode = resolveTotalClassificationCode(bundle.classifications);
  const contributors: WaterfallDatum[] = [];
  let explicitTotal: number | null = null;

  for (const obs of bundle.observations) {
    if (!isValidNumber(obs.value)) {
      continue;
    }
    if (effectiveRegion && obs.region_code !== effectiveRegion) {
      continue;
    }
    if (obs.period_year !== activePeriod.year || obs.period_quarter !== activePeriod.quarter) {
      continue;
    }
    if (obs.measure === 'sumber_pertumbuhan') {
      if (obs.classification_code === totalCode) {
        explicitTotal = obs.value;
        continue;
      }
      const cls = byCode.get(obs.classification_code);
      if (cls && cls.level !== 1) {
        continue;
      }
      contributors.push({
        code: obs.classification_code,
        name: cls?.short_name ?? cls?.name ?? obs.classification_code,
        value: obs.value,
      });
    }
  }

  if (contributors.length === 0) {
    return [];
  }

  contributors.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  const top = contributors.slice(0, maxItems);
  const rest = contributors.slice(maxItems);
  if (rest.length > 0) {
    const otherSum = rest.reduce((acc, item) => acc + item.value, 0);
    top.push({
      code: 'LAINNYA',
      name: 'Lainnya',
      value: Number(otherSum.toFixed(4)),
    });
  }

  const computedTotal =
    explicitTotal ?? Number(contributors.reduce((acc, item) => acc + item.value, 0).toFixed(4));

  return [
    ...top,
    { code: 'TOTAL', name: 'Total Pertumbuhan', value: computedTotal, isTotal: true },
  ];
}

/** Selektor Stacked Bar 100% (distribusi persentase top N sektor + Lainnya per periode tersedia). */
export function selectStackedShareData(
  bundle: DataBundleResponse,
  filter: DatasetFilterState,
  maxSectors = 7,
): StackedShareResult {
  const { byCode } = buildClassificationMap(bundle.classifications);
  const effectiveRegion = resolveEffectiveRegion(bundle, filter.region);
  const totalCode = resolveTotalClassificationCode(bundle.classifications);
  const level1Codes = new Set(
    bundle.classifications.filter((c) => c.level === 1 && c.code !== totalCode).map((c) => c.code),
  );

  const periods = selectAvailablePeriods(bundle.observations, effectiveRegion, filter.basis);
  if (periods.length === 0) {
    return { periods: [], series: [] };
  }

  const matrix = new Map<string, Map<string, number>>();
  const cumulativeByCode = new Map<string, number>();

  for (const obs of bundle.observations) {
    if (!isValidNumber(obs.value) || obs.value < 0) {
      continue;
    }
    if (effectiveRegion && obs.region_code !== effectiveRegion) {
      continue;
    }
    if (obs.price_basis !== filter.basis) {
      continue;
    }
    if (obs.measure !== 'distribusi' && obs.measure !== 'nilai') {
      continue;
    }
    if (!level1Codes.has(obs.classification_code)) {
      continue;
    }
    const pKey = `${obs.period_year}-${obs.period_quarter}`;
    let perPeriod = matrix.get(pKey);
    if (!perPeriod) {
      perPeriod = new Map<string, number>();
      matrix.set(pKey, perPeriod);
    }
    if (obs.measure === 'distribusi' || !perPeriod.has(obs.classification_code)) {
      perPeriod.set(obs.classification_code, obs.value);
      cumulativeByCode.set(
        obs.classification_code,
        (cumulativeByCode.get(obs.classification_code) ?? 0) + obs.value,
      );
    }
  }

  const sortedCodes = Array.from(cumulativeByCode.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([code]) => code);

  const topCodes = sortedCodes.slice(0, maxSectors);
  const otherCodes = sortedCodes.slice(maxSectors);

  const series: StackedShareResult['series'] = topCodes.map((code) => ({
    code,
    name: byCode.get(code)?.short_name ?? byCode.get(code)?.name ?? code,
    values: [],
  }));

  if (otherCodes.length > 0) {
    series.push({ code: 'LAINNYA', name: 'Lainnya', values: [] });
  }

  const activePeriods: PeriodOption[] = [];

  for (const period of periods) {
    const pKey = `${period.year}-${period.quarter}`;
    const perPeriod = matrix.get(pKey);
    if (!perPeriod || perPeriod.size === 0) {
      continue;
    }

    let sum = 0;
    for (const v of perPeriod.values()) {
      sum += v;
    }
    if (sum <= 0) {
      continue;
    }

    activePeriods.push(period);
    topCodes.forEach((code, idx) => {
      const raw = perPeriod.get(code) ?? 0;
      const pct = Number(((raw / sum) * 100).toFixed(2));
      series[idx]?.values.push(pct);
    });

    if (otherCodes.length > 0) {
      let otherRaw = 0;
      for (const code of otherCodes) {
        otherRaw += perPeriod.get(code) ?? 0;
      }
      const otherSeries = series[series.length - 1];
      otherSeries?.values.push(Number(((otherRaw / sum) * 100).toFixed(2)));
    }
  }

  return { periods: activePeriods, series };
}

/** Selektor Horizontal Bar Peringkat (terurut menurun berdasarkan nilai/laju periode aktif). */
export function selectHorizontalRankItems(
  bundle: DataBundleResponse,
  filter: DatasetFilterState,
  activePeriod: PeriodOption | null,
): HorizontalRankDatum[] {
  if (!activePeriod) {
    return [];
  }

  const { byCode } = buildClassificationMap(bundle.classifications);
  const effectiveRegion = resolveEffectiveRegion(bundle, filter.region);
  const totalCode = resolveTotalClassificationCode(bundle.classifications);
  const items: HorizontalRankDatum[] = [];

  for (const obs of bundle.observations) {
    if (!isValidNumber(obs.value)) {
      continue;
    }
    if (effectiveRegion && obs.region_code !== effectiveRegion) {
      continue;
    }
    if (obs.period_year !== activePeriod.year || obs.period_quarter !== activePeriod.quarter) {
      continue;
    }
    if (obs.measure !== filter.measure) {
      continue;
    }
    if (filter.measure === 'nilai' && obs.price_basis !== filter.basis) {
      continue;
    }
    if (obs.classification_code === totalCode) {
      continue;
    }
    const cls = byCode.get(obs.classification_code);
    if (cls && cls.level !== 1) {
      continue;
    }
    items.push({
      code: obs.classification_code,
      name: cls?.short_name ?? cls?.name ?? obs.classification_code,
      value: obs.value,
      figureStatus: obs.figure_status,
    });
  }

  return items.sort((a, b) => b.value - a.value);
}

/** Menghitung ringkasan 4 kartu KPI utama untuk periode aktif dari Data Bundle. */
export function selectKpiSnapshot(
  bundle: DataBundleResponse,
  filter: DatasetFilterState,
  activePeriod: PeriodOption | null,
): KpiSnapshot {
  if (!activePeriod) {
    return {
      period: null,
      totalValue: null,
      yoyGrowth: null,
      qtqGrowth: null,
      topSector: null,
      figureStatus: 'tetap',
    };
  }

  let totalValue: number | null = null;
  let yoyGrowth: number | null = null;
  let qtqGrowth: number | null = null;
  let figureStatus: FigureStatus = 'tetap';
  const effectiveRegion = resolveEffectiveRegion(bundle, filter.region);
  const totalCode = resolveTotalClassificationCode(bundle.classifications);

  for (const obs of bundle.observations) {
    if (!isValidNumber(obs.value)) {
      continue;
    }
    if (effectiveRegion && obs.region_code !== effectiveRegion) {
      continue;
    }
    if (obs.period_year !== activePeriod.year || obs.period_quarter !== activePeriod.quarter) {
      continue;
    }
    if (obs.classification_code !== totalCode) {
      continue;
    }
    if (obs.measure === 'nilai' && obs.price_basis === filter.basis) {
      totalValue = obs.value;
      figureStatus = obs.figure_status;
    } else if (obs.measure === 'yoy') {
      yoyGrowth = obs.value;
    } else if (obs.measure === 'qtq') {
      qtqGrowth = obs.value;
    }
  }

  const treemap = selectTreemapNodes(bundle, { ...filter, parent: '' }, activePeriod);
  const top = treemap[0];

  if (totalValue === null && treemap.length > 0) {
    totalValue = Number(treemap.reduce((acc, item) => acc + item.value, 0).toFixed(4));
  }

  return {
    period: activePeriod,
    totalValue,
    yoyGrowth,
    qtqGrowth,
    topSector: top
      ? { code: top.code, name: top.name, sharePercent: Number(top.sharePercent.toFixed(2)) }
      : null,
    figureStatus,
  };
}

function attachDelta(
  rawPoints: { period: PeriodOption; value: number; figureStatus: FigureStatus }[],
  mode: 'percent' | 'diff',
): IndicatorSeriesPoint[] {
  const byKey = new Map<string, number>();
  for (const pt of rawPoints) {
    byKey.set(`${pt.period.year}-${pt.period.quarter}`, pt.value);
  }
  return rawPoints.map((pt) => {
    // Hanya hitung perubahan bila periode tahun sebelumnya benar-benar tersedia (Skip Empty Periods)
    const prevKey = `${pt.period.year - 1}-${pt.period.quarter}`;
    const prevVal = byKey.get(prevKey);
    let deltaFromPrev: number | null = null;
    if (prevVal !== undefined) {
      if (mode === 'percent' && prevVal !== 0) {
        deltaFromPrev = Number((((pt.value - prevVal) / Math.abs(prevVal)) * 100).toFixed(2));
      } else if (mode === 'diff') {
        deltaFromPrev = Number((pt.value - prevVal).toFixed(2));
      }
    }
    return { ...pt, deltaFromPrev };
  });
}

function buildPeriodRankForIndicator(
  bundle: DataBundleResponse,
  effectiveRegion: string,
  totalCode: string,
  byCode: Map<string, ClassificationItem>,
  targetPeriod: PeriodOption | null,
  basis: string,
  measure: string,
): HorizontalRankDatum[] {
  if (!targetPeriod) {
    return [];
  }
  const items: HorizontalRankDatum[] = [];
  for (const obs of bundle.observations) {
    if (!isValidNumber(obs.value)) {
      continue;
    }
    if (effectiveRegion && obs.region_code !== effectiveRegion) {
      continue;
    }
    if (obs.period_year !== targetPeriod.year || obs.period_quarter !== targetPeriod.quarter) {
      continue;
    }
    if (obs.measure !== measure) {
      continue;
    }
    if (measure === 'nilai' && obs.price_basis !== basis) {
      continue;
    }
    if (obs.classification_code === totalCode) {
      continue;
    }
    const cls = byCode.get(obs.classification_code);
    if (cls && cls.level !== 1) {
      continue;
    }
    items.push({
      code: obs.classification_code,
      name: cls?.short_name ?? cls?.name ?? obs.classification_code,
      value: obs.value,
      figureStatus: obs.figure_status,
    });
  }
  return items.sort((a, b) => b.value - a.value);
}

/**
 * Selektor komprehensif 6 indikator utama PDRB (ADHB, ADHK, Distribusi, YoY,
 * Indeks Implisit, dan Laju Implisit) lintas seluruh periode tersedia.
 * Tidak menyembunyikan data di balik filter periode dan tetap menegakkan Skip Empty Periods.
 */
export function selectSixIndicatorOverview(
  bundle: DataBundleResponse,
  filter: DatasetFilterState,
): SixIndicatorOverview {
  const effectiveRegion = resolveEffectiveRegion(bundle, filter.region);
  const totalCode = resolveTotalClassificationCode(bundle.classifications);
  const { byCode } = buildClassificationMap(bundle.classifications);
  const allPeriods = selectAvailablePeriods(bundle.observations, effectiveRegion);

  const selectedPeriod =
    filter.year !== null
      ? (allPeriods.find(
          (p) =>
            p.year === filter.year && (filter.quarter === null || p.quarter === filter.quarter),
        ) ?? null)
      : null;

  const summaryPeriod = selectedPeriod ?? allPeriods[allPeriods.length - 1] ?? null;

  const entityCode = filter.sector || totalCode;
  const isSpecificEntity = Boolean(filter.sector && filter.sector !== totalCode);
  const entityMeta = byCode.get(entityCode);
  const entityLabel = isSpecificEntity
    ? `${entityMeta?.name ?? entityCode} (${entityCode})`
    : (entityMeta?.name ?? 'Total PDRB');

  const level1Codes = new Set(
    bundle.classifications.filter((c) => c.level === 1 && c.code !== totalCode).map((c) => c.code),
  );

  // Kumpulkan seri langsung untuk entityCode (atau agregasi eksak level-1 bila baris total belum tersedia)
  const directMap = (basisFilter: string | null, measure: string) => {
    const out = new Map<string, { value: number; status: FigureStatus }>();
    for (const obs of bundle.observations) {
      if (!isValidNumber(obs.value)) {
        continue;
      }
      if (effectiveRegion && obs.region_code !== effectiveRegion) {
        continue;
      }
      if (obs.classification_code !== entityCode || obs.measure !== measure) {
        continue;
      }
      if (basisFilter && obs.price_basis !== basisFilter) {
        continue;
      }
      out.set(`${obs.period_year}-${obs.period_quarter}`, {
        value: obs.value,
        status: obs.figure_status,
      });
    }
    return out;
  };

  const sumLevel1Map = (basisFilter: string, measure: string) => {
    const out = new Map<string, { value: number; status: FigureStatus }>();
    for (const obs of bundle.observations) {
      if (!isValidNumber(obs.value)) {
        continue;
      }
      if (effectiveRegion && obs.region_code !== effectiveRegion) {
        continue;
      }
      if (obs.price_basis !== basisFilter || obs.measure !== measure) {
        continue;
      }
      if (!level1Codes.has(obs.classification_code)) {
        continue;
      }
      const key = `${obs.period_year}-${obs.period_quarter}`;
      const prev = out.get(key);
      out.set(key, {
        value: Number(((prev?.value ?? 0) + obs.value).toFixed(4)),
        status: prev?.status ?? obs.figure_status,
      });
    }
    return out;
  };

  let isAggregateComputed = false;

  let adhbMap = directMap('ADHB', 'nilai');
  if (adhbMap.size === 0 && !isSpecificEntity) {
    adhbMap = sumLevel1Map('ADHB', 'nilai');
    if (adhbMap.size > 0) {
      isAggregateComputed = true;
    }
  }

  let adhkMap = directMap('ADHK', 'nilai');
  if (adhkMap.size === 0 && !isSpecificEntity) {
    adhkMap = sumLevel1Map('ADHK', 'nilai');
    if (adhkMap.size > 0) {
      isAggregateComputed = true;
    }
  }

  // Indeks Implisit: ambil langsung bila ada, atau hitung eksak (ADHB / ADHK) * 100
  let idxMap = directMap('IMPLISIT', 'indeks_implisit');
  if (idxMap.size === 0) {
    idxMap = new Map();
    for (const p of allPeriods) {
      const k = `${p.year}-${p.quarter}`;
      const b = adhbMap.get(k);
      const kVal = adhkMap.get(k);
      if (b && kVal && kVal.value > 0) {
        idxMap.set(k, {
          value: Number(((b.value / kVal.value) * 100).toFixed(2)),
          status: b.status,
        });
      }
    }
  }

  // Pertumbuhan YoY: ambil langsung bila ada, atau hitung eksak dari ADHK hanya jika t-1 tersedia
  let yoyMap = directMap(null, 'yoy');
  if (yoyMap.size === 0) {
    yoyMap = new Map();
    for (const p of allPeriods) {
      const kCur = `${p.year}-${p.quarter}`;
      const kPrev = `${p.year - 1}-${p.quarter}`;
      const cur = adhkMap.get(kCur);
      const prev = adhkMap.get(kPrev);
      if (cur && prev && prev.value > 0) {
        yoyMap.set(kCur, {
          value: Number((((cur.value - prev.value) / prev.value) * 100).toFixed(2)),
          status: cur.status,
        });
      }
    }
  }

  // Laju Implisit: ambil langsung bila ada, atau hitung eksak dari Indeks Implisit hanya jika t-1 tersedia
  let lajuIdxMap = directMap('IMPLISIT', 'laju_implisit');
  if (lajuIdxMap.size === 0) {
    lajuIdxMap = new Map();
    for (const p of allPeriods) {
      const kCur = `${p.year}-${p.quarter}`;
      const kPrev = `${p.year - 1}-${p.quarter}`;
      const cur = idxMap.get(kCur);
      const prev = idxMap.get(kPrev);
      if (cur && prev && prev.value > 0) {
        lajuIdxMap.set(kCur, {
          value: Number((((cur.value - prev.value) / prev.value) * 100).toFixed(2)),
          status: cur.status,
        });
      }
    }
  }

  const distDirectMap = directMap(null, 'distribusi');

  const toOrdered = (map: Map<string, { value: number; status: FigureStatus }>) =>
    allPeriods
      .map((p) => {
        const hit = map.get(`${p.year}-${p.quarter}`);
        return hit ? { period: p, value: hit.value, figureStatus: hit.status } : null;
      })
      .filter((x): x is { period: PeriodOption; value: number; figureStatus: FigureStatus } =>
        Boolean(x),
      );

  const adhbSeries = attachDelta(toOrdered(adhbMap), 'percent');
  const adhkSeries = attachDelta(toOrdered(adhkMap), 'percent');
  const distribusiEntitySeries = attachDelta(toOrdered(distDirectMap), 'diff');
  const yoySeries = attachDelta(toOrdered(yoyMap), 'diff');
  const indeksImplisitSeries = attachDelta(toOrdered(idxMap), 'percent');
  const lajuImplisitSeries = attachDelta(toOrdered(lajuIdxMap), 'diff');

  const distribusiShare = selectStackedShareData(bundle, { ...filter, basis: 'ADHB' }, 7);

  // Perbandingan antar-wilayah/sektor saat pengguna memilih periode spesifik
  const comparisonTarget = selectedPeriod ?? summaryPeriod;
  const periodComparison = {
    adhb: buildPeriodRankForIndicator(
      bundle,
      effectiveRegion,
      totalCode,
      byCode,
      comparisonTarget,
      'ADHB',
      'nilai',
    ),
    adhk: buildPeriodRankForIndicator(
      bundle,
      effectiveRegion,
      totalCode,
      byCode,
      comparisonTarget,
      'ADHK',
      'nilai',
    ),
    distribusi: buildPeriodRankForIndicator(
      bundle,
      effectiveRegion,
      totalCode,
      byCode,
      comparisonTarget,
      'ADHB',
      'distribusi',
    ),
    yoy: buildPeriodRankForIndicator(
      bundle,
      effectiveRegion,
      totalCode,
      byCode,
      comparisonTarget,
      'ADHK',
      'yoy',
    ),
    indeksImplisit: buildPeriodRankForIndicator(
      bundle,
      effectiveRegion,
      totalCode,
      byCode,
      comparisonTarget,
      'IMPLISIT',
      'indeks_implisit',
    ),
    lajuImplisit: buildPeriodRankForIndicator(
      bundle,
      effectiveRegion,
      totalCode,
      byCode,
      comparisonTarget,
      'IMPLISIT',
      'laju_implisit',
    ),
  };

  // Ringkasan angka utama pada periode aktif/terbaru
  const findAt = (series: IndicatorSeriesPoint[], p: PeriodOption | null) =>
    p
      ? (series.find((pt) => pt.period.year === p.year && pt.period.quarter === p.quarter) ?? null)
      : null;

  const adhbAt = findAt(adhbSeries, summaryPeriod);
  const adhkAt = findAt(adhkSeries, summaryPeriod);
  const yoyAt = findAt(yoySeries, summaryPeriod);
  const idxAt = findAt(indeksImplisitSeries, summaryPeriod);
  const lajuIdxAt = findAt(lajuImplisitSeries, summaryPeriod);
  const distEntityAt = findAt(distribusiEntitySeries, summaryPeriod);

  let distribusiSummary: SixIndicatorSummary['distribusi'] = null;
  if (isSpecificEntity && distEntityAt) {
    distribusiSummary = {
      code: entityCode,
      name: entityMeta?.short_name ?? entityMeta?.name ?? entityCode,
      sharePercent: Number(distEntityAt.value.toFixed(2)),
    };
  } else if (periodComparison.distribusi[0]) {
    distribusiSummary = {
      code: periodComparison.distribusi[0].code,
      name: periodComparison.distribusi[0].name,
      sharePercent: Number(periodComparison.distribusi[0].value.toFixed(2)),
    };
  } else if (summaryPeriod) {
    const treemap = selectTreemapNodes(
      bundle,
      { ...filter, basis: 'ADHB', parent: '' },
      summaryPeriod,
    );
    if (treemap[0]) {
      distribusiSummary = {
        code: treemap[0].code,
        name: treemap[0].name,
        sharePercent: Number(treemap[0].sharePercent.toFixed(2)),
      };
    }
  }

  return {
    allPeriods,
    selectedPeriod,
    entityCode,
    entityLabel,
    isAggregateComputed,
    adhbSeries,
    adhkSeries,
    distribusiShare,
    distribusiEntitySeries,
    yoySeries,
    indeksImplisitSeries,
    lajuImplisitSeries,
    periodComparison,
    summary: {
      period: summaryPeriod,
      adhb: adhbAt
        ? {
            value: adhbAt.value,
            deltaPercent: adhbAt.deltaFromPrev,
            figureStatus: adhbAt.figureStatus,
          }
        : null,
      adhk: adhkAt
        ? {
            value: adhkAt.value,
            deltaPercent: adhkAt.deltaFromPrev,
            figureStatus: adhkAt.figureStatus,
          }
        : null,
      distribusi: distribusiSummary,
      yoy: yoyAt ? { value: yoyAt.value, figureStatus: yoyAt.figureStatus } : null,
      indeksImplisit: idxAt ? { value: idxAt.value, figureStatus: idxAt.figureStatus } : null,
      lajuImplisit: lajuIdxAt
        ? { value: lajuIdxAt.value, figureStatus: lajuIdxAt.figureStatus }
        : null,
    },
  };
}
