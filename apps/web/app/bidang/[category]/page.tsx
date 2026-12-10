import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DomainCategoryView } from '@/features/domains/components/DomainCategoryView';
import { DOMAIN_CATEGORY_SLUGS, getDomainCategory } from '@/lib/content/domains';

export function generateStaticParams() {
  return DOMAIN_CATEGORY_SLUGS.map((category) => ({ category }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  const meta = getDomainCategory(category);
  if (!meta) {
    return { title: 'Bidang Tidak Ditemukan' };
  }
  return {
    title: `${meta.label} — Portal Indikator SINERGI`,
    description: meta.description,
  };
}

export default async function DomainCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const meta = getDomainCategory(category);
  if (!meta) {
    notFound();
  }
  return <DomainCategoryView category={meta.slug} />;
}
