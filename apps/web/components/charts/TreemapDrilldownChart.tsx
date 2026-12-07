'use client';

import { ChevronRight } from 'lucide-react';
import { useMemo } from 'react';

import { useTheme } from '@/components/theme/ThemeProvider';
import type { TreemapNodeDatum } from '@/lib/query/selectors';
import { buildTreemapOption } from './chart-options';
import { ChartWrapper } from './ChartWrapper';
import { useChartRuntimePrefs } from './useChartRuntimePrefs';

export interface BreadcrumbCrumb {
  code: string;
  label: string;
}

export interface TreemapDrilldownChartProps {
  title: string;
  description?: string;
  nodes: readonly TreemapNodeDatum[];
  unit?: string;
  breadcrumbs: readonly BreadcrumbCrumb[];
  onNavigateCrumb: (code: string) => void;
  onDrillDown?: (code: string) => void;
  highlightedCode?: string | null;
  onHighlightCode?: (code: string | null) => void;
  exportFilename?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function TreemapDrilldownChart({
  title,
  description,
  nodes,
  unit = 'Miliar Rp',
  breadcrumbs,
  onNavigateCrumb,
  onDrillDown,
  highlightedCode = null,
  onHighlightCode,
  exportFilename = 'sinergi-treemap-struktur',
  loading = false,
  error = null,
  onRetry,
}: TreemapDrilldownChartProps) {
  const { theme } = useTheme();
  const { reducedMotion, isMobile } = useChartRuntimePrefs();

  const option = useMemo(() => {
    if (nodes.length === 0) {
      return null;
    }
    return buildTreemapOption(nodes, {
      theme,
      reducedMotion,
      isMobile,
      unit,
      highlightedCode,
    });
  }, [nodes, theme, reducedMotion, isMobile, unit, highlightedCode]);

  const handleItemClick = (code: string) => {
    const clicked = nodes.find((n) => n.code === code);
    if (clicked?.hasChildren && onDrillDown) {
      onDrillDown(code);
    }
  };

  return (
    <ChartWrapper
      title={title}
      {...(description ? { description } : {})}
      exportFilename={exportFilename}
      option={option}
      loading={loading}
      error={error}
      {...(onRetry ? { onRetry } : {})}
      onItemClick={handleItemClick}
      {...(onHighlightCode ? { onHighlightCode } : {})}
      headerExtra={
        breadcrumbs.length > 0 ? (
          <nav
            aria-label="Breadcrumb drill-down struktur ekonomi"
            className="flex flex-wrap items-center gap-1 text-xs"
          >
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <span key={crumb.code || 'root'} className="inline-flex items-center gap-1">
                  {idx > 0 && (
                    <ChevronRight className="h-3.5 w-3.5 text-text-muted" aria-hidden="true" />
                  )}
                  {isLast ? (
                    <span className="font-semibold text-text-primary">{crumb.label}</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigateCrumb(crumb.code)}
                      className="rounded px-1.5 py-0.5 font-medium text-primary hover:bg-primary-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
                    >
                      {crumb.label}
                    </button>
                  )}
                </span>
              );
            })}
          </nav>
        ) : undefined
      }
    />
  );
}
