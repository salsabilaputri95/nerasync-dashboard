'use client';

import { ErrorStatePanel } from '@/components/ui/state-panels';

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main-content" className="mx-auto max-w-2xl px-4 py-16">
      <ErrorStatePanel
        title="Terjadi Gangguan Sementara"
        description={
          error.message ||
          'Halaman tidak dapat ditampilkan saat ini. Silakan muat ulang dalam beberapa saat.'
        }
        onRetry={reset}
      />
    </main>
  );
}
