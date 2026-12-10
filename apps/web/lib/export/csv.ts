import type { ClassificationItem, DataBundleResponse, FigureStatus } from '@/lib/api/client';
import type { DatasetFilterState } from '@/lib/query/filter-parsers';
import type { PeriodOption } from '@/lib/query/selectors';

const VALID_NEGATIVE_NUMBER_RE = /^-[0-9]+([.,][0-9]+)?%?$/;

/**
 * Menetralisir risiko CSV/Excel Formula Injection (=, +, -, @, \t, \r)
 * sambil mempertahankan angka negatif sah (mis. -1.20 atau -1,20%).
 */
export function sanitizeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) {
    return '';
  }
  const str = String(raw);
  if (str.length === 0) {
    return '';
  }
  const first = str.charAt(0);
  if (first === '=' || first === '+' || first === '@' || first === '\t' || first === '\r') {
    return `'${str}`;
  }
  if (first === '-' && !VALID_NEGATIVE_NUMBER_RE.test(str.trim())) {
    return `'${str}`;
  }
  return str;
}

function escapeCsvField(field: string): string {
  const safe = sanitizeCsvCell(field);
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/** Membangun konten CSV berformat RFC 4180 + UTF-8 BOM aman formula injection. */
export function buildSafeCsvContent(
  headers: readonly string[],
  rows: readonly (readonly (string | number | null | undefined)[])[],
  includeBom = true,
): string {
  const lines: string[] = [headers.map((h) => escapeCsvField(h)).join(',')];
  for (const row of rows) {
    lines.push(
      row
        .map((cell) => escapeCsvField(cell === null || cell === undefined ? '' : String(cell)))
        .join(','),
    );
  }
  const body = lines.join('\r\n');
  return includeBom ? `\uFEFF${body}` : body;
}

export interface HierarchicalTableRow {
  code: string;
  name: string;
  level: number;
  isTotal: boolean;
  valuesByPeriod: Record<string, number | null>;
  statusByPeriod: Record<string, FigureStatus>;
  subRows: HierarchicalTableRow[];
}

/**
 * Menyusun pohon baris hierarkis (expand/collapse) untuk TanStack Table v8
 * dari DataBundle + periode tersedia (tanpa tahun/periode kosong).
 */
export function buildHierarchicalTableRows(
  bundle: DataBundleResponse,
  periods: readonly PeriodOption[],
  filter: Pick<DatasetFilterState, 'region' | 'basis' | 'measure' | 'q'>,
): HierarchicalTableRow[] {
  const valueMap = new Map<string, Map<string, number>>();
  const statusMap = new Map<string, Map<string, FigureStatus>>();

  for (const obs of bundle.observations) {
    if (obs.value === null || obs.value === undefined || !Number.isFinite(obs.value)) {
      continue;
    }
    if (filter.region && obs.region_code !== filter.region) {
      continue;
    }
    if (obs.measure !== filter.measure) {
      continue;
    }
    if (filter.measure === 'nilai' && obs.price_basis !== filter.basis) {
      continue;
    }
    const pKey = `${obs.period_year}-${obs.period_quarter}`;
    let perCodeVal = valueMap.get(obs.classification_code);
    if (!perCodeVal) {
      perCodeVal = new Map<string, number>();
      valueMap.set(obs.classification_code, perCodeVal);
    }
    perCodeVal.set(pKey, obs.value);

    let perCodeStatus = statusMap.get(obs.classification_code);
    if (!perCodeStatus) {
      perCodeStatus = new Map<string, FigureStatus>();
      statusMap.set(obs.classification_code, perCodeStatus);
    }
    perCodeStatus.set(pKey, obs.figure_status);
  }

  const childrenByParent = new Map<string, ClassificationItem[]>();
  const roots: ClassificationItem[] = [];
  let totalItem: ClassificationItem | null = null;

  const sortedCls = [...bundle.classifications].sort((a, b) => a.sort_order - b.sort_order);
  const totalCode = sortedCls.find((c) => c.level === 0 || c.code === 'TOTAL')?.code ?? 'TOTAL';
  for (const cls of sortedCls) {
    if (cls.code === 'TOTAL' || cls.level === 0) {
      totalItem = cls;
      continue;
    }
    if (!cls.parent_code || cls.parent_code === totalCode || cls.level === 1) {
      roots.push(cls);
    } else {
      const existing = childrenByParent.get(cls.parent_code);
      if (existing) {
        existing.push(cls);
      } else {
        childrenByParent.set(cls.parent_code, [cls]);
      }
    }
  }

  const qLower = filter.q.trim().toLowerCase();

  function toNode(cls: ClassificationItem): HierarchicalTableRow | null {
    const rawChildren = childrenByParent.get(cls.code) ?? [];
    const subRows: HierarchicalTableRow[] = [];
    for (const ch of rawChildren) {
      const node = toNode(ch);
      if (node) {
        subRows.push(node);
      }
    }

    const matchesQuery =
      qLower === '' ||
      cls.code.toLowerCase().includes(qLower) ||
      cls.name.toLowerCase().includes(qLower) ||
      (cls.short_name?.toLowerCase().includes(qLower) ?? false);

    if (!matchesQuery && subRows.length === 0) {
      return null;
    }

    const valuesByPeriod: Record<string, number | null> = {};
    const statusByPeriod: Record<string, FigureStatus> = {};
    const cVals = valueMap.get(cls.code);
    const cStats = statusMap.get(cls.code);

    for (const p of periods) {
      const pKey = `${p.year}-${p.quarter}`;
      valuesByPeriod[p.label] = cVals?.get(pKey) ?? null;
      statusByPeriod[p.label] = cStats?.get(pKey) ?? 'tetap';
    }

    return {
      code: cls.code,
      name: cls.name,
      level: cls.level,
      isTotal: cls.code === 'TOTAL' || cls.level === 0,
      valuesByPeriod,
      statusByPeriod,
      subRows,
    };
  }

  const rows: HierarchicalTableRow[] = [];
  for (const root of roots) {
    const node = toNode(root);
    if (node) {
      rows.push(node);
    }
  }

  if (totalItem) {
    const totalNode = toNode(totalItem);
    if (totalNode) {
      rows.push({ ...totalNode, isTotal: true, subRows: [] });
    }
  }

  return rows;
}
