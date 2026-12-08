import type { Metadata } from 'next';
import Link from 'next/link';

import { MarkdownArticle } from '@/components/content/MarkdownArticle';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { METHODOLOGY_MARKDOWN } from '@/lib/content/glossary';

export const metadata: Metadata = {
  title: 'Metodologi & Konsep PDRB',
  description:
    'Penjelasan konsep ADHB/ADHK, tahun dasar 2010, rumus YoY/QtQ/CtC, aturan Skip Empty Periods, dan penanda kualitas angka BPS.',
};

export default function MethodologyPage() {
  return (
    <main id="main-content" className="mx-auto max-w-4xl space-y-6 px-4 py-8 md:px-6 lg:px-8">
      <header className="border-b border-border pb-5">
        <Badge variant="info" className="mb-2">
          Dokumentasi Teknis Statistik
        </Badge>
        <h1 className="text-2xl font-bold tracking-tight text-text-primary md:text-3xl">
          Metodologi &amp; Standar Perhitungan SINERGI
        </h1>
        <p className="mt-1 max-w-[70ch] text-sm text-text-secondary md:text-base">
          Ringkasan konsep harga, rumus indikator turunan, mekanisme validasi otomatis, dan aturan
          penayangan data pada portal publik SINERGI.
        </p>
      </header>

      <Card>
        <CardContent className="pt-6">
          <MarkdownArticle content={METHODOLOGY_MARKDOWN} />
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4 text-sm">
        <span className="text-text-secondary">
          Ingin mencari definisi singkat istilah tertentu?
        </span>
        <Link href="/glosarium" className="font-semibold text-primary hover:underline">
          Buka Glosarium Lengkap →
        </Link>
      </div>
    </main>
  );
}
