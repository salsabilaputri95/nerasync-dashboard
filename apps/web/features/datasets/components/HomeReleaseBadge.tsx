'use client';

import { Badge } from '@/components/ui/badge';
import { usePublicDatasetsQuery } from '@/features/datasets/hooks/useDatasetQuery';

/** Badge periode rilis & status basis data publik pada Hero Beranda (berbagi cache TanStack Query). */
export function HomeReleaseBadge() {
  const { data: datasets, isSuccess } = usePublicDatasetsQuery();
  const latestRelease = datasets?.[0]?.release_period ?? null;
  const hasDatasets = Boolean(datasets && datasets.length > 0);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge variant="info">
        {latestRelease ? `Rilis Aktif · ${latestRelease}` : 'Portal Publik Zero-Login'}
      </Badge>
      <Badge variant={hasDatasets || isSuccess ? 'success' : 'neutral'}>
        {hasDatasets
          ? `▲ ${datasets?.length} Dataset Publik Aktif`
          : isSuccess
            ? '▲ Basis Data Publik Terhubung'
            : 'Portal Analitik Resmi BPS'}
      </Badge>
    </div>
  );
}
