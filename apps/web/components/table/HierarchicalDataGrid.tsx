'use client';

import {
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  useReactTable,
  type ColumnDef,
  type ExpandedState,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ChevronDown, ChevronRight, Download, Search } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

import { FigureStatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyStatePanel, ErrorStatePanel, SkeletonCard } from '@/components/ui/state-panels';
import { buildSafeCsvContent, type HierarchicalTableRow } from '@/lib/export/csv';
import { formatGrowthPercent, formatStatNumber } from '@/lib/format/number';
import type { PeriodOption } from '@/lib/query/selectors';
import { cn } from '@/lib/utils/cn';

export interface HierarchicalDataGridProps {
  title: string;
  description?: string;
  rows: readonly HierarchicalTableRow[];
  periods: readonly PeriodOption[];
  unit?: string;
  isPercentMeasure?: boolean;
  exportFilename?: string;
  highlightedCode?: string | null;
  onHighlightCode?: (code: string | null) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function HierarchicalDataGrid({
  title,
  description,
  rows,
  periods,
  unit = 'Miliar Rupiah',
  isPercentMeasure = false,
  exportFilename = 'sinergi-tabel-data',
  highlightedCode = null,
  onHighlightCode,
  loading = false,
  error = null,
  onRetry,
}: HierarchicalDataGridProps) {
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const [localQuery, setLocalQuery] = useState('');
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const filteredRows = useMemo(() => {
    const q = localQuery.trim().toLowerCase();
    if (!q) {
      return [...rows];
    }
    const filterTree = (list: readonly HierarchicalTableRow[]): HierarchicalTableRow[] => {
      const out: HierarchicalTableRow[] = [];
      for (const item of list) {
        const sub = filterTree(item.subRows);
        const match = item.code.toLowerCase().includes(q) || item.name.toLowerCase().includes(q);
        if (match || sub.length > 0) {
          out.push({ ...item, subRows: sub });
        }
      }
      return out;
    };
    return filterTree(rows);
  }, [rows, localQuery]);

  const columns = useMemo<ColumnDef<HierarchicalTableRow>[]>(() => {
    const firstCol: ColumnDef<HierarchicalTableRow> = {
      id: 'classification',
      header: () => <span className="text-left">Kode &amp; Uraian</span>,
      cell: ({ row }) => {
        const data = row.original;
        const canExpand = row.getCanExpand();
        const isExpanded = row.getIsExpanded();
        const indentPx = Math.max(0, row.depth) * 16;

        return (
          <div className="flex items-center gap-1.5" style={{ paddingLeft: `${indentPx}px` }}>
            {canExpand ? (
              <button
                type="button"
                onClick={row.getToggleExpandedHandler()}
                aria-expanded={isExpanded}
                aria-label={`${isExpanded ? 'Tutup' : 'Buka'} subkategori ${data.name}`}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-text-secondary hover:bg-surface-alt hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
              >
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            ) : (
              <span className="inline-block w-5 shrink-0" aria-hidden="true" />
            )}
            <span className="font-mono text-xs text-text-muted">{data.code}</span>
            <span
              className={cn(
                'truncate text-sm',
                data.isTotal ? 'font-bold text-text-primary' : 'font-medium text-text-primary',
              )}
              title={data.name}
            >
              {data.name}
            </span>
          </div>
        );
      },
    };

    const periodCols: ColumnDef<HierarchicalTableRow>[] = periods.map((p) => ({
      id: `period-${p.label}`,
      header: () => <span className="block text-right tabular-nums">{p.label}</span>,
      cell: ({ row }) => {
        const val = row.original.valuesByPeriod[p.label];
        const status = row.original.statusByPeriod[p.label];
        const formatted = isPercentMeasure ? formatGrowthPercent(val) : formatStatNumber(val);

        const toneClass =
          isPercentMeasure && typeof val === 'number'
            ? val > 0
              ? 'text-[var(--ui-status-success)]'
              : val < 0
                ? 'text-[var(--ui-status-error)]'
                : 'text-text-primary'
            : 'text-text-primary';

        return (
          <div className="flex items-center justify-end gap-1 text-right tabular-nums">
            <span className={cn('text-sm', row.original.isTotal && 'font-bold', toneClass)}>
              {formatted}
            </span>
            <FigureStatusBadge status={status} />
          </div>
        );
      },
    }));

    return [firstCol, ...periodCols];
  }, [periods, isPercentMeasure]);

  const table = useReactTable({
    data: filteredRows,
    columns,
    state: { expanded },
    onExpandedChange: setExpanded,
    getSubRows: (row) => row.subRows,
    getCoreRowModel: getCoreRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
  });

  const tableRows = table.getRowModel().rows;

  const rowVirtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 44,
    overscan: 10,
  });

  const virtualItems = rowVirtualizer.getVirtualItems();
  const totalHeight = rowVirtualizer.getTotalSize();
  const paddingTop = virtualItems.length > 0 ? (virtualItems[0]?.start ?? 0) : 0;
  const paddingBottom =
    virtualItems.length > 0
      ? Math.max(0, totalHeight - (virtualItems[virtualItems.length - 1]?.end ?? 0))
      : 0;

  const handleExportCsv = () => {
    const headers = ['Kode', 'Uraian', ...periods.map((p) => p.label), 'Satuan', 'Sumber'];
    const csvRows = tableRows.map((row) => {
      const d = row.original;
      return [
        d.code,
        d.name,
        ...periods.map((p) => {
          const v = d.valuesByPeriod[p.label];
          return v === null || v === undefined ? '' : String(v);
        }),
        isPercentMeasure ? '%' : unit,
        'BPS — SINERGI',
      ];
    });
    const content = buildSafeCsvContent(headers, csvRows);
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exportFilename}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        <div className="no-print flex flex-wrap items-center gap-2">
          <div className="relative">
            <label htmlFor={`filter-${exportFilename}`} className="sr-only">
              Cari sektor atau komponen pada tabel
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <input
              id={`filter-${exportFilename}`}
              type="search"
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
              placeholder="Saring sektor/komponen..."
              className="h-10 w-52 rounded-md border border-border-strong bg-surface pl-9 pr-3 text-sm text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
            />
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleExportCsv}
            disabled={tableRows.length === 0}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Unduh CSV
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        {loading ? (
          <SkeletonCard className="h-[360px]" />
        ) : error ? (
          <ErrorStatePanel description={error} {...(onRetry ? { onRetry } : {})} />
        ) : tableRows.length === 0 ? (
          <EmptyStatePanel
            title="Tidak ada baris yang cocok"
            description="Coba hapus kata kunci pencarian atau pilih periode lain."
            {...(localQuery
              ? { actionLabel: 'Reset Pencarian', onAction: () => setLocalQuery('') }
              : {})}
          />
        ) : (
          <div
            ref={scrollContainerRef}
            className="max-h-[480px] overflow-auto rounded-md border border-border"
            tabIndex={0}
            role="region"
            aria-label={title}
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 z-20 bg-surface-alt">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id} className="border-b-2 border-border-strong">
                    {hg.headers.map((header, idx) => (
                      <th
                        key={header.id}
                        scope="col"
                        className={cn(
                          'whitespace-nowrap px-3 py-3 text-xs font-semibold uppercase tracking-wide text-text-secondary',
                          idx === 0
                            ? 'sticky left-0 z-30 min-w-[180px] max-w-[46vw] bg-surface-alt shadow-[4px_0_8px_-2px_rgba(15,23,42,0.08)] md:min-w-[280px]'
                            : 'min-w-[116px]',
                        )}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {paddingTop > 0 && (
                  <tr>
                    <td colSpan={columns.length} style={{ height: `${paddingTop}px` }} />
                  </tr>
                )}
                {virtualItems.map((vRow) => {
                  const row = tableRows[vRow.index];
                  if (!row) {
                    return null;
                  }
                  const isHighlighted = highlightedCode === row.original.code;
                  const isTotal = row.original.isTotal;

                  return (
                    <tr
                      key={row.id}
                      onMouseEnter={() => onHighlightCode?.(row.original.code)}
                      onMouseLeave={() => onHighlightCode?.(null)}
                      className={cn(
                        'border-b border-border transition-colors duration-[var(--ui-dur-fast)]',
                        isTotal && 'border-t-2 border-t-border-strong bg-surface-alt font-bold',
                        !isTotal && !isHighlighted && 'bg-surface hover:bg-surface-alt',
                        isHighlighted && 'bg-primary-subtle',
                      )}
                    >
                      {row.getVisibleCells().map((cell, idx) => (
                        <td
                          key={cell.id}
                          className={cn(
                            'px-3 py-2.5',
                            idx === 0 &&
                              cn(
                                'sticky left-0 z-10 min-w-[180px] max-w-[46vw] shadow-[4px_0_8px_-2px_rgba(15,23,42,0.08)] md:min-w-[280px]',
                                isHighlighted
                                  ? 'border-l-[3px] border-l-primary bg-primary-subtle'
                                  : isTotal
                                    ? 'bg-surface-alt'
                                    : 'bg-surface',
                              ),
                          )}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {paddingBottom > 0 && (
                  <tr>
                    <td colSpan={columns.length} style={{ height: `${paddingBottom}px` }} />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-text-muted">
          Satuan: {isPercentMeasure ? 'Persen (%)' : unit} · Penanda: * sementara, ** sangat
          sementara, r revisi · Sumber: Badan Pusat Statistik (SINERGI).
        </p>
      </CardContent>
    </Card>
  );
}
