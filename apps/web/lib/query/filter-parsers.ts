import { parseAsInteger, parseAsString, parseAsStringLiteral } from 'nuqs/server';

export const PRICE_BASIS_OPTIONS = ['ADHB', 'ADHK', 'IMPLISIT'] as const;
export type PriceBasisFilter = (typeof PRICE_BASIS_OPTIONS)[number];

export const MEASURE_OPTIONS = [
  'nilai',
  'yoy',
  'qtq',
  'ctc',
  'distribusi',
  'sumber_pertumbuhan',
  'indeks_implisit',
  'laju_implisit',
] as const;
export type MeasureFilter = (typeof MEASURE_OPTIONS)[number];

/** Parser URL state (nuqs) yang sinkron antara Server Components dan Client Components. */
export const datasetFilterParsers = {
  basis: parseAsStringLiteral(PRICE_BASIS_OPTIONS).withDefault('ADHK'),
  measure: parseAsStringLiteral(MEASURE_OPTIONS).withDefault('nilai'),
  year: parseAsInteger,
  quarter: parseAsInteger,
  region: parseAsString.withDefault('7300'),
  sector: parseAsString.withDefault(''),
  parent: parseAsString.withDefault(''),
  q: parseAsString.withDefault(''),
};

export interface DatasetFilterState {
  basis: PriceBasisFilter;
  measure: MeasureFilter;
  year: number | null;
  quarter: number | null;
  region: string;
  sector: string;
  parent: string;
  q: string;
}

export const DEFAULT_DATASET_FILTER: DatasetFilterState = {
  basis: 'ADHK',
  measure: 'nilai',
  year: null,
  quarter: null,
  region: '7300',
  sector: '',
  parent: '',
  q: '',
};
