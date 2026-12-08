'use client';

import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { MarkdownArticle } from '@/components/content/MarkdownArticle';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyStatePanel } from '@/components/ui/state-panels';
import type { GlossaryItem } from '@/lib/api/client';

export function GlossaryBrowser({ items }: { items: readonly GlossaryItem[] }) {
  const [filter, setFilter] = useState('');

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) {
      return [...items];
    }
    return items.filter(
      (item) =>
        item.term.toLowerCase().includes(q) ||
        item.definition_md.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q),
    );
  }, [items, filter]);

  return (
    <div className="space-y-6">
      <div className="relative max-w-md">
        <label
          htmlFor="glossary-search"
          className="mb-1.5 block text-sm font-medium text-text-secondary"
        >
          Saring istilah statistik
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <input
            id="glossary-search"
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Cari mis. ADHB, YoY, Implisit..."
            className="h-11 w-full rounded-md border border-border-strong bg-surface pl-10 pr-4 text-sm text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyStatePanel
          title="Istilah tidak ditemukan"
          description="Coba kata kunci lain atau hapus saringan."
          actionLabel="Tampilkan Semua Istilah"
          onAction={() => setFilter('')}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((item) => (
            <Card key={item.slug} id={item.slug} className="scroll-mt-24">
              <CardHeader className="pb-2">
                <CardTitle>{item.term}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <MarkdownArticle content={item.definition_md} />
                {item.related_terms.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-2">
                    <span className="text-xs text-text-muted">Terkait:</span>
                    {item.related_terms.map((rel) => (
                      <a key={rel} href={`#${rel}`}>
                        <Badge
                          variant="neutral"
                          className="hover:border-primary hover:text-primary"
                        >
                          #{rel}
                        </Badge>
                      </a>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
