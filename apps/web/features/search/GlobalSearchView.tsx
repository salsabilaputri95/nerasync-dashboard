'use client';

import { ArrowRight, BookOpen, Database, Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

import { MarkdownArticle } from '@/components/content/MarkdownArticle';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyStatePanel } from '@/components/ui/state-panels';
import type { DatasetSummary, GlossaryItem } from '@/lib/api/client';

export function GlobalSearchView({
  initialQuery,
  datasets,
  glossary,
}: {
  initialQuery: string;
  datasets: readonly DatasetSummary[];
  glossary: readonly GlossaryItem[];
}) {
  const [query, setQuery] = useState(initialQuery);
  const qLower = query.trim().toLowerCase();

  const matchedDatasets = useMemo(() => {
    if (!qLower) {
      return [...datasets];
    }
    return datasets.filter(
      (d) =>
        d.title.toLowerCase().includes(qLower) ||
        d.slug.toLowerCase().includes(qLower) ||
        (d.description?.toLowerCase().includes(qLower) ?? false),
    );
  }, [datasets, qLower]);

  const matchedGlossary = useMemo(() => {
    if (!qLower) {
      return [...glossary];
    }
    return glossary.filter(
      (g) =>
        g.term.toLowerCase().includes(qLower) ||
        g.definition_md.toLowerCase().includes(qLower) ||
        g.slug.toLowerCase().includes(qLower),
    );
  }, [glossary, qLower]);

  return (
    <div className="space-y-6">
      <div className="relative max-w-xl">
        <label
          htmlFor="global-search-input"
          className="mb-1.5 block text-sm font-medium text-text-secondary"
        >
          Cari dataset atau istilah statistik
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <input
            id="global-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari mis. ADHK, YoY, atau PDRB..."
            maxLength={100}
            className="h-11 w-full rounded-md border border-border-strong bg-surface pl-10 pr-4 text-sm text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
          />
        </div>
      </div>

      {matchedDatasets.length === 0 && matchedGlossary.length === 0 ? (
        <EmptyStatePanel
          title="Hasil pencarian tidak ditemukan"
          description={`Tidak ada dataset publik atau istilah glosarium yang cocok dengan "${query}".`}
          actionLabel="Hapus Kata Kunci"
          onAction={() => setQuery('')}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section aria-labelledby="hasil-dataset-heading" className="space-y-3">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 id="hasil-dataset-heading" className="text-lg font-semibold text-text-primary">
                Dataset Publik ({matchedDatasets.length})
              </h2>
            </div>
            {matchedDatasets.length === 0 ? (
              <p className="rounded-lg border border-border bg-surface p-4 text-sm text-text-muted">
                Tidak ada dataset publik yang cocok.
              </p>
            ) : (
              matchedDatasets.map((ds) => (
                <Card key={ds.slug}>
                  <CardHeader className="pb-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="info">{ds.classification_scheme}</Badge>
                      {ds.release_period && <Badge variant="neutral">{ds.release_period}</Badge>}
                    </div>
                    <CardTitle className="text-base">{ds.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <Link
                      href={`/data/${ds.slug}`}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
                    >
                      Buka Dataset
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </CardContent>
                </Card>
              ))
            )}
          </section>

          <section aria-labelledby="hasil-glosarium-heading" className="space-y-3">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 id="hasil-glosarium-heading" className="text-lg font-semibold text-text-primary">
                Istilah Glosarium ({matchedGlossary.length})
              </h2>
            </div>
            {matchedGlossary.length === 0 ? (
              <p className="rounded-lg border border-border bg-surface p-4 text-sm text-text-muted">
                Tidak ada istilah glosarium yang cocok.
              </p>
            ) : (
              matchedGlossary.map((item) => (
                <Card key={item.slug}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">
                      <Link
                        href={`/glosarium#${item.slug}`}
                        className="text-primary hover:underline"
                      >
                        {item.term}
                      </Link>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <MarkdownArticle content={item.definition_md} />
                  </CardContent>
                </Card>
              ))
            )}
          </section>
        </div>
      )}
    </div>
  );
}
