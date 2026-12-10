import { describe, expect, it } from 'vitest';

import {
  DOMAIN_CATEGORIES,
  DOMAIN_CATEGORY_SLUGS,
  formatIndicatorHeadline,
  getDomainCategory,
  getIndicatorTypeMeta,
} from '@/lib/content/domains';

describe('Multi-domain taxonomy & formatting', () => {
  it('defines exactly 6 thematic domain categories', () => {
    expect(DOMAIN_CATEGORIES).toHaveLength(6);
    expect(DOMAIN_CATEGORY_SLUGS).toHaveLength(6);
    expect(getDomainCategory('ekonomi-pdrb')?.wave).toBe(1);
    expect(getDomainCategory('pertanian-pangan')?.wave).toBe(2);
    expect(getDomainCategory('tidak-ada')).toBeUndefined();
  });

  it('formats indicator headlines cleanly according to unit and type', () => {
    expect(formatIndicatorHeadline(null, 'percent', 'Persen')).toBe('—');
    expect(formatIndicatorHeadline(8.06, 'percent', 'Persen')).toBe('8,06%');
    expect(formatIndicatorHeadline(462511, 'nominal', 'Rp/kapita/bulan')).toBe('Rp 462.511');
    expect(formatIndicatorHeadline(705200, 'multi_pdrb', 'Miliar Rupiah')).toContain('Rp');
    expect(formatIndicatorHeadline(94.12, 'index', 'Indeks')).toBe('94,12');
    expect(formatIndicatorHeadline(9436000, 'count', 'Jiwa')).toBe('9.436.000');
    expect(formatIndicatorHeadline(5466592, 'count', 'Ton GKG')).toBe('5.466.592');
    expect(formatIndicatorHeadline(128450, 'count', 'Pelanggan')).toBe('128.450');
    expect(formatIndicatorHeadline(4520.5, 'nominal', 'Juta Rupiah')).toBe('4.520,50');
  });

  it('marks all 6 domain descriptions ready without stale Gelombang 2 pending labels', () => {
    for (const cat of DOMAIN_CATEGORIES) {
      expect(cat.description).not.toContain('(Gelombang 2)');
    }
  });

  it('returns distinct badge and chart kind metadata per indicator type', () => {
    expect(getIndicatorTypeMeta('percent').chartKind).toBe('line');
    expect(getIndicatorTypeMeta('index').chartKind).toBe('index');
    expect(getIndicatorTypeMeta('growth').chartKind).toBe('growth');
    expect(getIndicatorTypeMeta('nominal').chartKind).toBe('bar');
  });
});
