'use client';

import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  Database,
  FileText,
  GraduationCap,
  Sprout,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorStatePanel, SkeletonCard } from '@/components/ui/state-panels';
import { usePublicDatasetsQuery } from '@/features/datasets/hooks/useDatasetQuery';
import type { DatasetSummary } from '@/lib/api/client';
import { DOMAIN_CATEGORIES, type DomainCategorySlug } from '@/lib/content/domains';
import { GlobalIndicatorSearch } from './GlobalIndicatorSearch';
import { IndicatorSparklineCard } from './IndicatorSparklineCard';
import { MacroSummaryStrip } from './MacroSummaryStrip';

const DOMAIN_ICONS: Record<DomainCategorySlug, typeof TrendingUp> = {
  'ekonomi-pdrb': TrendingUp,
  'kemiskinan-naker': Wallet,
  'pendidikan-kesehatan': GraduationCap,
  'kependudukan-gender': Users,
  'pertanian-pangan': Sprout,
  'infrastruktur-polkam': Building2,
};

/**
 * Beranda Portal Multi-Bidang SINERGI (terinspirasi DINAMO BPS Klungkung,
 * mempertahankan palet & tipografi resmi BPS #004A8F / #15803D / #C2410C).
 */
export function HomeMultiDomainPortal() {
  const { data: datasets = [], isLoading, isError, refetch } = usePublicDatasetsQuery();

  const stats = useMemo(() => {
    const countsByCategory = new Map<string, number>();
    let minYear = Infinity;
    let maxYear = -Infinity;

    for (const ds of datasets) {
      const cat = ds.category ?? 'ekonomi-pdrb';
      countsByCategory.set(cat, (countsByCategory.get(cat) ?? 0) + 1);
      const spark = ds.sparkline_summary;
      if (spark?.series && spark.series.length > 0) {
        const firstYr = spark.series[0]?.year;
        const lastYr = spark.series[spark.series.length - 1]?.year;
        if (typeof firstYr === 'number' && firstYr < minYear) minYear = firstYr;
        if (typeof lastYr === 'number' && lastYr > maxYear) maxYear = lastYr;
      }
      if (typeof spark?.latest_year === 'number' && spark.latest_year > maxYear) {
        maxYear = spark.latest_year;
      }
    }

    const activeDomains = DOMAIN_CATEGORIES.filter(
      (c) => (countsByCategory.get(c.slug) ?? 0) > 0,
    ).length;

    return {
      totalIndicators: datasets.length,
      activeDomains,
      yearRange:
        Number.isFinite(minYear) && Number.isFinite(maxYear)
          ? `${minYear}–${maxYear}`
          : '2015–2025',
      latestYear: Number.isFinite(maxYear) ? String(maxYear) : '2025',
      countsByCategory,
    };
  }, [datasets]);

  // 6 indikator flagship lintas seluruh bidang aktif untuk MacroSummaryStrip
  const macroStripItems = useMemo(() => {
    const preferredOrder: DomainCategorySlug[] = [
      'ekonomi-pdrb',
      'kemiskinan-naker',
      'pendidikan-kesehatan',
      'kependudukan-gender',
      'pertanian-pangan',
      'infrastruktur-polkam',
    ];
    const picked: DatasetSummary[] = [];
    for (const slug of preferredOrder) {
      const match =
        datasets.find((d) => d.category === slug && d.is_featured) ??
        datasets.find((d) => d.category === slug);
      if (match) {
        picked.push(match);
      }
    }
    return picked;
  }, [datasets]);

  // Indikator sorotan utama yang terdistribusi merata lintas seluruh 6 bidang (maks 8 kartu)
  const featuredCards = useMemo(() => {
    const byCat = new Map<string, DatasetSummary[]>();
    for (const d of datasets) {
      if (!d.is_featured) continue;
      const cat = d.category ?? 'ekonomi-pdrb';
      const arr = byCat.get(cat) ?? [];
      arr.push(d);
      byCat.set(cat, arr);
    }
    const balanced: DatasetSummary[] = [];
    for (let round = 0; round < 3 && balanced.length < 8; round++) {
      for (const cat of DOMAIN_CATEGORIES) {
        const list = byCat.get(cat.slug);
        const item = list?.[round];
        if (item && balanced.length < 8) {
          balanced.push(item);
        }
      }
    }
    if (balanced.length > 0) {
      return balanced;
    }
    return datasets.slice(0, 8);
  }, [datasets]);

  return (
    <main
      id="main-content"
      className="mx-auto max-w-[1280px] space-y-10 px-4 py-7 md:px-6 md:py-9 lg:px-8"
    >
      {/* Hero Portal Eksekutif Multi-Bidang */}
      <section className="relative overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <div className="h-1.5 w-full bg-primary" aria-hidden="true" />
        <div className="p-6 md:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info">Portal Data Publik · Tanpa Login</Badge>
              <Badge variant="neutral">Provinsi Sulawesi Selatan · 24 Kab/Kota</Badge>
              {!isLoading && datasets.length > 0 && (
                <Badge variant="success">Rentang Data {stats.yearRange}</Badge>
              )}
            </div>
            <Link
              href="/metodologi"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Metodologi &amp; Sumber BPS
            </Link>
          </div>

          <div className="mt-4 grid gap-6 lg:grid-cols-[1.45fr_1fr] lg:items-end">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-text-primary md:text-4xl">
                SINERGI — Indikator Makro &amp; Sektoral BPS
              </h1>
              <p className="mt-2.5 max-w-[68ch] text-sm leading-relaxed text-text-secondary md:text-base">
                Eksplorasi langsung seluruh indikator strategis Provinsi Sulawesi Selatan lintas{' '}
                <strong>6 bidang tematik</strong> — 6 indikator utama PDRB, Kemiskinan &amp;
                Ketenagakerjaan, Pendidikan &amp; Kesehatan, Kependudukan &amp; Gender, Pertanian
                &amp; Pangan, hingga Infrastruktur, Politik &amp; Keamanan — langsung dari publikasi
                resmi BPS.
              </p>

              {/* Pencarian Instan Lintas Bidang */}
              <div className="mt-5 max-w-2xl">
                <GlobalIndicatorSearch />
              </div>

              {/* Chip Lompat Cepat Bidang */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {DOMAIN_CATEGORIES.map((cat) => {
                  const count = stats.countsByCategory.get(cat.slug) ?? 0;
                  return (
                    <Link
                      key={cat.slug}
                      href={`/bidang/${cat.slug}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-alt px-3 py-1 text-xs font-medium text-text-secondary transition-colors hover:border-primary hover:bg-primary-subtle hover:text-primary"
                    >
                      <span>{cat.shortLabel}</span>
                      {count > 0 && (
                        <span className="rounded-full bg-surface px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-primary">
                          {count}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* 3 Stat Pill Ringkas + CTA Utama */}
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg border border-border bg-surface-alt p-3 text-center">
                  <p className="text-2xl font-bold tabular-nums text-primary">
                    {isLoading ? '…' : stats.totalIndicators}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-text-muted">Indikator Aktif</p>
                </div>
                <div className="rounded-lg border border-border bg-surface-alt p-3 text-center">
                  <p className="text-2xl font-bold tabular-nums text-text-primary">
                    {isLoading ? '…' : `${stats.activeDomains}/6`}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-text-muted">Bidang Aktif</p>
                </div>
                <div className="rounded-lg border border-border bg-surface-alt p-3 text-center">
                  <p className="text-2xl font-bold tabular-nums text-[var(--ui-secondary)]">
                    {isLoading ? '…' : stats.latestYear}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-text-muted">Periode Terbaru</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <Button asChild size="md" className="flex-1">
                  <Link href="/bidang/ekonomi-pdrb">
                    Buka 6 Indikator PDRB
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="md">
                  <Link href="/data">
                    <Database className="h-4 w-4" aria-hidden="true" />
                    Semua Data
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {isError && (
        <ErrorStatePanel
          title="Gagal memuat katalog indikator publik"
          description="Layanan data publik sedang mengalami gangguan sementara. Silakan coba muat ulang."
          onRetry={() => void refetch()}
        />
      )}

      {/* Pita Ringkasan Makro Lintas Bidang + Tombol Salin Ringkasan */}
      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
          <SkeletonCard className="h-28" />
          <SkeletonCard className="h-28" />
          <SkeletonCard className="h-28" />
          <SkeletonCard className="h-28" />
        </div>
      ) : (
        <MacroSummaryStrip items={macroStripItems} />
      )}

      {/* 6 Bidang Tematik Utama */}
      <section aria-labelledby="bidang-tematik-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2
              id="bidang-tematik-heading"
              className="text-xl font-bold tracking-tight text-text-primary md:text-2xl"
            >
              Jelajahi Menurut Bidang Tematik
            </h2>
            <p className="text-sm text-text-secondary">
              Pilih bidang untuk melihat grafik interaktif seluruh periode sekaligus, filter
              indikator, dan perbandingan 24 Kabupaten/Kota.
            </p>
          </div>
          <Link href="/data" className="text-sm font-semibold text-primary hover:underline">
            Penjelajah Katalog Lengkap →
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {DOMAIN_CATEGORIES.map((cat) => {
            const Icon = DOMAIN_ICONS[cat.slug];
            const count = stats.countsByCategory.get(cat.slug) ?? 0;
            const isWave1Active = count > 0;
            return (
              <Link
                key={cat.slug}
                href={`/bidang/${cat.slug}`}
                className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)] focus-visible:ring-offset-2"
              >
                <Card className="flex h-full flex-col justify-between transition-all duration-[var(--ui-dur-fast)] group-hover:border-primary group-hover:shadow-md">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-primary-subtle text-primary">
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </div>
                      {isWave1Active ? (
                        <Badge variant="success">{count} Indikator Aktif</Badge>
                      ) : (
                        <Badge variant="neutral">Gelombang 2</Badge>
                      )}
                    </div>
                    <CardTitle className="mt-3 text-base group-hover:text-primary">
                      {cat.label}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col justify-between gap-3 pt-1">
                    <p className="text-xs leading-relaxed text-text-secondary">{cat.description}</p>
                    <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs">
                      <span className="truncate text-[11px] text-text-muted">
                        Tab: {cat.sourceTabs.join(', ')}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary">
                        Buka Bidang
                        <ArrowRight
                          className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Sorotan Indikator Utama dengan Sparkline */}
      <section aria-labelledby="sorotan-indikator-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2
              id="sorotan-indikator-heading"
              className="text-xl font-bold tracking-tight text-text-primary md:text-2xl"
            >
              Sorotan Indikator Utama
            </h2>
            <p className="text-sm text-text-secondary">
              Indikator terpilih lintas bidang beserta angka terbaru, arah tren, dan penjelasan
              singkat bahasa awam.
            </p>
          </div>
          <Link href="/data" className="text-sm font-semibold text-primary hover:underline">
            Lihat Semua {stats.totalIndicators > 0 ? stats.totalIndicators : ''} Indikator →
          </Link>
        </div>

        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy="true">
            <SkeletonCard className="h-48" />
            <SkeletonCard className="h-48" />
            <SkeletonCard className="h-48" />
            <SkeletonCard className="h-48" />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {featuredCards.map((ds) => (
              <IndicatorSparklineCard key={ds.slug} dataset={ds} showCategoryBadge />
            ))}
          </div>
        )}
      </section>

      {/* Akses Cepat Modul Khusus PDRB & Referensi */}
      <section aria-labelledby="akses-khusus-heading" className="space-y-3">
        <h2 id="akses-khusus-heading" className="text-lg font-semibold text-text-primary">
          Modul Analisis Khusus &amp; Referensi Statistik
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Link
            href="/pdrb-lapangan-usaha"
            className="flex items-center justify-between rounded-lg border border-border bg-surface p-4 transition-colors hover:border-primary"
          >
            <div className="flex items-center gap-3">
              <BarChart3 className="h-5 w-5 text-primary" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-text-primary">PDRB Lapangan Usaha</p>
                <p className="text-xs text-text-muted">17 kategori ekonomi &amp; drill-down</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-text-muted" aria-hidden="true" />
          </Link>
          <Link
            href="/pdrb-pengeluaran"
            className="flex items-center justify-between rounded-lg border border-border bg-surface p-4 transition-colors hover:border-primary"
          >
            <div className="flex items-center gap-3">
              <TrendingUp className="h-5 w-5 text-[var(--ui-secondary)]" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-text-primary">PDRB Pengeluaran</p>
                <p className="text-xs text-text-muted">Konsumsi, PMTB, &amp; net ekspor</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-text-muted" aria-hidden="true" />
          </Link>
          <Link
            href="/glosarium"
            className="flex items-center justify-between rounded-lg border border-border bg-surface p-4 transition-colors hover:border-primary"
          >
            <div className="flex items-center gap-3">
              <BookOpen className="h-5 w-5 text-primary" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-text-primary">Glosarium &amp; Rumus</p>
                <p className="text-xs text-text-muted">
                  ADHB, ADHK, YoY, Indeks Implisit, TPT, IPG
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-text-muted" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </main>
  );
}
