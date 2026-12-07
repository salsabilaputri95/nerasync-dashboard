import { describe, expect, it } from 'vitest';

import {
  formatCompactIdr,
  formatFigureStatusLabel,
  formatFigureStatusMarker,
  formatGrowthPercent,
  formatPeriodLabel,
  formatStatNumber,
} from './number';

describe('formatStatNumber', () => {
  it('formats standard positive numbers with id-ID separators', () => {
    expect(formatStatNumber(523456.78)).toBe('523.456,78');
  });

  it('formats zero and negative values cleanly', () => {
    expect(formatStatNumber(0)).toBe('0,00');
    expect(formatStatNumber(-12.345)).toBe('-12,35');
  });

  it('returns em dash for null, undefined, or non-finite inputs', () => {
    expect(formatStatNumber(null)).toBe('—');
    expect(formatStatNumber(undefined)).toBe('—');
    expect(formatStatNumber(Number.NaN)).toBe('—');
  });
});

describe('formatGrowthPercent', () => {
  it('prepends non-color directional markers for positive, negative, and zero growth', () => {
    expect(formatGrowthPercent(5.12)).toBe('▲ +5,12%');
    expect(formatGrowthPercent(-1.2)).toBe('▼ -1,20%');
    expect(formatGrowthPercent(0)).toBe('— 0,00%');
  });

  it('handles missing values safely', () => {
    expect(formatGrowthPercent(null)).toBe('—');
  });
});

describe('formatCompactIdr, figure status, and period labels', () => {
  it('abbreviates billions into T, M, and Jt cleanly', () => {
    expect(formatCompactIdr(812300)).toBe('Rp 812,3 T');
    expect(formatCompactIdr(48.2)).toBe('Rp 48,2 M');
    expect(formatCompactIdr(-1200)).toBe('-Rp 1,2 T');
    expect(formatCompactIdr(null)).toBe('—');
  });

  it('maps BPS figure status markers and accessible labels', () => {
    expect(formatFigureStatusMarker('sementara')).toBe('*');
    expect(formatFigureStatusMarker('sangat_sementara')).toBe('**');
    expect(formatFigureStatusMarker('revisi')).toBe('r');
    expect(formatFigureStatusMarker('tetap')).toBe('');
    expect(formatFigureStatusLabel('sangat_sementara')).toContain('**');
  });

  it('formats annual and quarterly period labels', () => {
    expect(formatPeriodLabel(2025, 0)).toBe('2025');
    expect(formatPeriodLabel(2025, 3)).toBe('2025-TW3');
  });
});
