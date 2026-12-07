import { AlertTriangle, Database, Lock, RefreshCw } from 'lucide-react';

import { Button } from './button';
import { cn } from '@/lib/utils/cn';

export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Memuat data..."
      className={cn(
        'min-h-[144px] animate-pulse rounded-lg border border-border bg-surface p-5 shadow-sm',
        className,
      )}
    >
      <div className="h-3 w-28 rounded bg-surface-alt" />
      <div className="mt-4 h-8 w-40 rounded bg-surface-alt" />
      <div className="mt-4 h-10 w-full rounded bg-surface-alt" />
    </div>
  );
}

export function EmptyStatePanel({
  title = 'Data belum tersedia',
  description = 'Belum ada observasi yang memenuhi kriteria filter atau periode yang dipilih.',
  actionLabel,
  onAction,
}: {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center rounded-lg border border-dashed border-border-strong bg-surface p-6 text-center">
      <Database className="h-8 w-8 text-text-muted" aria-hidden="true" />
      <h4 className="mt-3 text-base font-semibold text-text-primary">{title}</h4>
      <p className="mt-1 max-w-md text-sm text-text-secondary">{description}</p>
      {actionLabel && onAction && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

export function ErrorStatePanel({
  title = 'Gagal memuat data',
  description = 'Terjadi gangguan saat mengambil indikator dari server publik.',
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex min-h-[220px] flex-col items-center justify-center rounded-lg border border-[var(--ui-status-error)] bg-[var(--ui-status-error-bg)] p-6 text-center"
    >
      <AlertTriangle className="h-8 w-8 text-[var(--ui-status-error)]" aria-hidden="true" />
      <h4 className="mt-3 text-base font-semibold text-text-primary">{title}</h4>
      <p className="mt-1 max-w-md text-sm text-text-secondary">{description}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Muat Ulang
        </Button>
      )}
    </div>
  );
}

export function RestrictedStatePanel({
  title = 'Data belum tersedia untuk publik',
  description = 'Indikator yang Anda cari tidak ditemukan atau masih menunggu jadwal rilis resmi.',
}: {
  title?: string;
  description?: string;
}) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center rounded-lg border border-border bg-surface p-6 text-center">
      <Lock className="h-8 w-8 text-text-muted" aria-hidden="true" />
      <h4 className="mt-3 text-base font-semibold text-text-primary">{title}</h4>
      <p className="mt-1 max-w-md text-sm text-text-secondary">{description}</p>
    </div>
  );
}
