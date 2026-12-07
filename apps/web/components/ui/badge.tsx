import type { HTMLAttributes } from 'react';

import {
  formatFigureStatusLabel,
  formatFigureStatusMarker,
  type FigureStatusValue,
} from '@/lib/format/number';
import { cn } from '@/lib/utils/cn';

export type BadgeVariant = 'neutral' | 'success' | 'warning' | 'error' | 'info' | 'provisional';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const badgeStyles: Record<BadgeVariant, string> = {
  neutral: 'bg-surface-alt text-text-secondary border-border',
  success: 'bg-[var(--ui-status-success-bg)] text-[var(--ui-status-success)] border-transparent',
  warning: 'bg-[var(--ui-status-warning-bg)] text-[var(--ui-status-warning)] border-transparent',
  error: 'bg-[var(--ui-status-error-bg)] text-[var(--ui-status-error)] border-transparent',
  info: 'bg-[var(--ui-status-info-bg)] text-[var(--ui-status-info)] border-transparent',
  provisional:
    'bg-[var(--ui-status-provisional-bg)] text-[var(--ui-status-provisional)] border-transparent',
};

export function Badge({ className, variant = 'neutral', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-pill border px-2.5 py-0.5 text-xs font-semibold tabular-nums',
        badgeStyles[variant],
        className,
      )}
      {...props}
    />
  );
}

/** Menampilkan penanda status angka BPS (*, **, r) dengan label non-warna aksesibel. */
export function FigureStatusBadge({ status }: { status: FigureStatusValue | string | undefined }) {
  const marker = formatFigureStatusMarker(status);
  if (!marker) {
    return null;
  }

  const label = formatFigureStatusLabel(status);
  const variant: BadgeVariant =
    status === 'sangat_sementara' ? 'provisional' : status === 'revisi' ? 'info' : 'warning';

  return (
    <Badge variant={variant} title={label} aria-label={label}>
      <span aria-hidden="true">{marker}</span>
    </Badge>
  );
}
