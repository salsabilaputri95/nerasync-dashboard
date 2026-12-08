import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="no-print mt-12 border-t border-border bg-surface pb-20 pt-8 md:pb-8">
      <div className="mx-auto flex max-w-[1280px] flex-col justify-between gap-6 px-4 text-sm text-text-secondary md:flex-row md:items-center md:px-6 lg:px-8">
        <div>
          <p className="font-semibold text-text-primary">
            SINERGI — Sistem Informasi Neraca Terintegrasi
          </p>
          <p className="mt-1 text-xs text-text-muted">
            Portal diseminasi publik tanpa login untuk indikator PDRB Lapangan Usaha, Pengeluaran,
            dan Kabupaten/Kota · Sumber: Badan Pusat Statistik.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <Link href="/data" className="hover:text-primary hover:underline">
            Katalog Data
          </Link>
          <Link href="/glosarium" className="hover:text-primary hover:underline">
            Glosarium
          </Link>
          <Link href="/metodologi" className="hover:text-primary hover:underline">
            Metodologi
          </Link>
          <Link href="/api/health" className="hover:text-primary hover:underline">
            Status Layanan
          </Link>
        </div>
      </div>
    </footer>
  );
}
