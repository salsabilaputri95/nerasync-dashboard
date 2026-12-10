import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SkeletonCard } from '@/components/ui/state-panels';
import { DatasetAnalyticsView } from '@/features/datasets/components/DatasetAnalyticsView';
import { SingleIndicatorAnalyticsView } from '@/features/domains/components/SingleIndicatorAnalyticsView';
import { getDomainCategory, getIndicatorTypeMeta } from '@/lib/content/domains';
import { queryPublicDatasetBundleFromNeon } from '@/lib/db/public-reader';

export const dynamic = 'force-dynamic';

export default async function DatasetDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const bundle = await queryPublicDatasetBundleFromNeon(slug);

  // Anti-enumerasi: dataset tidak ada, Draft, hidden, atau pra-embargo -> 404 seragam.
  if (!bundle) {
    notFound();
  }

  const { dataset, available_periods } = bundle;
  const domainMeta = dataset.category ? getDomainCategory(dataset.category) : undefined;
  const typeMeta = getIndicatorTypeMeta(dataset.indicator_type);
  const isMultiPdrb =
    dataset.indicator_type === 'multi_pdrb' ||
    dataset.slug === 'pdrb-kabkota-sulsel' ||
    dataset.classification_scheme === 'PDRB_LU' ||
    dataset.classification_scheme === 'PDRB_PENG';

  const publishedDate = new Date(dataset.publish_at).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const citationText = `Badan Pusat Statistik. (${new Date(dataset.publish_at).getFullYear()}). ${dataset.title} (Versi #${dataset.version_no}, Rilis ${dataset.release_period ?? '-'}). Diakses melalui SINERGI pada ${publishedDate}.`;

  return (
    <main id="main-content" className="mx-auto max-w-[1280px] space-y-6 px-4 py-8 md:px-6 lg:px-8">
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1 text-xs text-text-muted"
      >
        <Link href="/" className="hover:text-primary hover:underline">
          Beranda
        </Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        {domainMeta ? (
          <>
            <Link
              href={`/bidang/${domainMeta.slug}`}
              className="hover:text-primary hover:underline"
            >
              {domainMeta.label}
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </>
        ) : (
          <>
            <Link href="/data" className="hover:text-primary hover:underline">
              Penjelajah Data
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </>
        )}
        <span className="font-semibold text-text-primary">{dataset.title}</span>
      </nav>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            {domainMeta && <Badge variant="info">{domainMeta.label}</Badge>}
            <Badge variant={typeMeta.badgeVariant}>{typeMeta.badgeLabel}</Badge>
            {dataset.source_tab && <Badge variant="neutral">Tab: {dataset.source_tab}</Badge>}
            <Badge variant="neutral">Versi #{dataset.version_no}</Badge>
            <Badge variant="success">Dipublikasikan {publishedDate}</Badge>
          </div>
          <CardTitle className="mt-1 text-xl">{dataset.title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-text-secondary">
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs tabular-nums text-text-muted">
            <span>Satuan: {dataset.unit}</span>
            {dataset.base_year && <span>Tahun Dasar: {dataset.base_year}</span>}
            <span>Periode Tersedia: {available_periods.length} periode</span>
            <span className="font-mono">Checksum: {dataset.checksum.slice(0, 12)}</span>
          </div>
          {dataset.release_note && (
            <p className="rounded-md bg-surface-alt p-3 text-xs text-text-secondary">
              <strong>Catatan Rilis:</strong> {dataset.release_note}
            </p>
          )}
          <div className="rounded-md border border-border bg-surface-alt p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
              Sitasi Disarankan
            </p>
            <p className="mt-1 font-mono text-xs text-text-primary">{citationText}</p>
          </div>
        </CardContent>
      </Card>

      <Suspense fallback={<SkeletonCard className="h-[420px]" />}>
        {isMultiPdrb ? (
          <DatasetAnalyticsView
            slug={dataset.slug}
            pageTitle={dataset.title}
            pageSubtitle={dataset.description ?? 'Eksplorasi interaktif dataset publik SINERGI.'}
          />
        ) : (
          <SingleIndicatorAnalyticsView bundle={bundle} />
        )}
      </Suspense>
    </main>
  );
}
