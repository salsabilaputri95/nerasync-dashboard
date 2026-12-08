import { describe, expect, it } from 'vitest';

import type { DataBundleResponse } from '@/lib/api/client';
import { buildHierarchicalTableRows, buildSafeCsvContent, sanitizeCsvCell } from './csv';

describe('CSV Formula Injection Sanitization & RFC 4180 Export', () => {
  it('neutralizes formula prefixes while preserving valid negative numbers', () => {
    expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeCsvCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(sanitizeCsvCell('@HYPERLINK("http://evil")')).toBe('\'@HYPERLINK("http://evil")');
    expect(sanitizeCsvCell('-evil()')).toBe("'-evil()");
    expect(sanitizeCsvCell('\t123')).toBe("'\t123");
    expect(sanitizeCsvCell('-1.20')).toBe('-1.20');
    expect(sanitizeCsvCell('-12,35%')).toBe('-12,35%');
    expect(sanitizeCsvCell(null)).toBe('');
  });

  it('produces UTF-8 BOM CSV with escaped quotes and sanitized cells', () => {
    const csv = buildSafeCsvContent(
      ['Kode', 'Uraian', 'Nilai'],
      [
        ['A', '=CMD("calc"), "Sektor"', -1.2],
        ['TOTAL', 'Produk Domestik', 100.5],
      ],
    );
    expect(csv.startsWith('\uFEFFKode,Uraian,Nilai\r\n')).toBe(true);
    expect(csv).toContain(`A,"'=CMD(""calc""), ""Sektor""",-1.2`);
  });
});

describe('buildHierarchicalTableRows', () => {
  const bundle: DataBundleResponse = {
    dataset: {
      slug: 'pdrb-lu',
      title: 'PDRB LU',
      description: null,
      classification_scheme: 'PDRB_LU',
      unit: 'Miliar Rp',
      base_year: 2010,
      version_no: 1,
      release_period: '2025',
      release_note: null,
      publish_at: '2026-05-01T00:00:00Z',
      checksum: 'checksum1234',
    },
    available_periods: [{ year: 2025, quarter: 0, label: '2025' }],
    classifications: [
      {
        scheme: 'PDRB_LU',
        code: 'C',
        parent_code: null,
        name: 'Industri Pengolahan',
        short_name: null,
        level: 1,
        sort_order: 1,
        allow_negative: false,
      },
      {
        scheme: 'PDRB_LU',
        code: 'C.10',
        parent_code: 'C',
        name: 'Industri Makanan',
        short_name: null,
        level: 2,
        sort_order: 2,
        allow_negative: false,
      },
      {
        scheme: 'PDRB_LU',
        code: 'TOTAL',
        parent_code: null,
        name: 'PDRB Total',
        short_name: null,
        level: 0,
        sort_order: 99,
        allow_negative: false,
      },
    ],
    observations: [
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
        value: 90,
        figure_status: 'sementara',
        is_derived: false,
      },
      {
        region_code: '7300',
        period_year: 2025,
        period_quarter: 0,
        price_basis: 'ADHK',
        classification_code: 'TOTAL',
        measure: 'nilai',
        value: 300,
        figure_status: 'sementara',
        is_derived: false,
      },
    ],
  };

  it('nests subcategories under parents and places TOTAL last', () => {
    const rows = buildHierarchicalTableRows(bundle, [{ year: 2025, quarter: 0, label: '2025' }], {
      region: '7300',
      basis: 'ADHK',
      measure: 'nilai',
      q: '',
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]?.code).toBe('C');
    expect(rows[0]?.subRows).toHaveLength(1);
    expect(rows[0]?.subRows[0]?.code).toBe('C.10');
    expect(rows[1]?.code).toBe('TOTAL');
    expect(rows[1]?.isTotal).toBe(true);
  });

  it('retains parent row when child matches search filter', () => {
    const rows = buildHierarchicalTableRows(bundle, [{ year: 2025, quarter: 0, label: '2025' }], {
      region: '7300',
      basis: 'ADHK',
      measure: 'nilai',
      q: 'Makanan',
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.code).toBe('C');
    expect(rows[0]?.subRows[0]?.code).toBe('C.10');
  });
});
