import { ArrowRight, BarChart3, BookOpen, Database, FileText, PieChart } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ActiveDatasetsCatalog } from '@/features/datasets/components/ActiveDatasetsCatalog';
import { HomeReleaseBadge } from '@/features/datasets/components/HomeReleaseBadge';

const EXPLORE_CARDS = [
  {
    href: '/pdrb-lapangan-usaha',
    title: 'PDRB Lapangan Usaha',
    description:
      'Analisis 17 kategori ekonomi, treemap drill-down subsektor, sumber pertumbuhan, dan tabel hierarki.',
    icon: BarChart3,
  },
  {
    href: '/pdrb-pengeluaran',
    title: 'PDRB Pengeluaran',
    description:
      'Konsumsi rumah tangga, pemerintah, PMTB, inventori, dan net ekspor beserta pergeseran distribusi 100%.',
    icon: PieChart,
  },
  {
    href: '/data',
    title: 'Penjelajah Data & Unduh',
    description:
      'Katalog dataset publik aktif, tabel virtualisasi lintas periode, dan ekspor CSV/XLSX aman.',
    icon: Database,
  },
  {
    href: '/glosarium',
    title: 'Glosarium & Metodologi',
    description:
      'Penjelasan bahasa awam untuk ADHB, ADHK, YoY, QtQ, CtC, Indeks Implisit, serta penanda * / ** / r.',
    icon: BookOpen,
  },
] as const;

export default function HomePage() {
  return (
    <main
      id="main-content"
      className="mx-auto max-w-[1280px] space-y-10 px-4 py-8 md:px-6 md:py-10 lg:px-8"
    >
      {/* Hero Ringkasan Makro (Static Edge Shell untuk LCP instan & 0 ms CPU Worker) */}
      <section className="rounded-lg border border-border bg-surface p-6 shadow-sm md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <HomeReleaseBadge />
          <Link
            href="/metodologi"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Baca Metodologi &amp; Rumus
          </Link>
        </div>

        <h1 className="mt-4 text-3xl font-bold tracking-tight text-text-primary md:text-4xl">
          Sistem Informasi Neraca Terintegrasi (SINERGI)
        </h1>
        <p className="mt-3 max-w-[70ch] text-base text-text-secondary md:text-lg">
          Dashboard analitik publik tanpa login untuk menelusuri indikator Produk Domestik Regional
          Bruto (PDRB) Lapangan Usaha, Pengeluaran, dan Kabupaten/Kota secara interaktif langsung
          dari publikasi resmi Tim Neraca Wilayah BPS.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button asChild size="lg">
            <Link href="/pdrb-lapangan-usaha">
              Eksplorasi PDRB Lapangan Usaha
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/data">Lihat Katalog Data</Link>
          </Button>
        </div>
      </section>

      {/* Pintu Masuk Utama Eksplorasi */}
      <section aria-labelledby="pintu-eksplorasi-heading" className="space-y-4">
        <div className="flex items-end justify-between gap-2">
          <div>
            <h2
              id="pintu-eksplorasi-heading"
              className="text-xl font-semibold text-text-primary md:text-2xl"
            >
              Modul Eksplorasi Publik
            </h2>
            <p className="text-sm text-text-secondary">
              Pilih pendekatan analisis ekonomi atau buka kamus istilah statistik.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {EXPLORE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.href}
                href={card.href}
                className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)] focus-visible:ring-offset-2"
              >
                <Card className="flex h-full flex-col justify-between p-5 transition-all duration-[var(--ui-dur-fast)] group-hover:border-primary group-hover:shadow-md">
                  <div>
                    <div className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-primary-subtle text-primary">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-text-primary group-hover:text-primary">
                      {card.title}
                    </h3>
                    <p className="mt-1.5 text-sm text-text-secondary">{card.description}</p>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-primary">
                    <span>Buka Halaman</span>
                    <ArrowRight
                      className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Daftar Dataset Publik Aktif */}
      <section aria-labelledby="dataset-aktif-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2
              id="dataset-aktif-heading"
              className="text-xl font-semibold text-text-primary md:text-2xl"
            >
              Dataset Publik Aktif
            </h2>
            <p className="text-sm text-text-secondary">
              Hanya dataset berstatus terpublikasi dan telah melewati validasi 20 aturan SINERGI.
            </p>
          </div>
          <Link href="/data" className="text-sm font-medium text-primary hover:underline">
            Semua Dataset →
          </Link>
        </div>

        <ActiveDatasetsCatalog variant="home" />
      </section>
    </main>
  );
}
