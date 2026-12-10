'use client';

import {
  BarChart3,
  BookOpen,
  Building2,
  Database,
  FileText,
  GraduationCap,
  Home,
  Menu,
  PieChart,
  Search,
  Sprout,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';

import { ThemeToggle } from '@/components/theme/ThemeToggle';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils/cn';

const DESKTOP_NAV = [
  { href: '/', label: 'Beranda' },
  { href: '/bidang/ekonomi-pdrb', label: 'Ekonomi' },
  { href: '/bidang/kemiskinan-naker', label: 'Kemiskinan' },
  { href: '/bidang/pendidikan-kesehatan', label: 'Pendidikan' },
  { href: '/bidang/kependudukan-gender', label: 'Penduduk' },
  { href: '/bidang/pertanian-pangan', label: 'Pertanian' },
  { href: '/bidang/infrastruktur-polkam', label: 'Infra & Polkam' },
  { href: '/data', label: 'Data' },
  { href: '/glosarium', label: 'Glosarium' },
] as const;

const MOBILE_BOTTOM_NAV = [
  { href: '/', shortLabel: 'Beranda', icon: Home },
  { href: '/bidang/ekonomi-pdrb', shortLabel: 'Ekonomi', icon: TrendingUp },
  { href: '/bidang/kemiskinan-naker', shortLabel: 'Sosial', icon: Wallet },
  { href: '/data', shortLabel: 'Data', icon: Database },
] as const;

const DRAWER_DOMAINS = [
  { href: '/bidang/ekonomi-pdrb', label: 'Ekonomi & PDRB (6 Indikator)', icon: TrendingUp },
  { href: '/bidang/kemiskinan-naker', label: 'Kemiskinan & Ketenagakerjaan', icon: Wallet },
  { href: '/bidang/pendidikan-kesehatan', label: 'Pendidikan & Kesehatan', icon: GraduationCap },
  { href: '/bidang/kependudukan-gender', label: 'Kependudukan & Gender', icon: Users },
  { href: '/bidang/pertanian-pangan', label: 'Pertanian & Pangan', icon: Sprout },
  {
    href: '/bidang/infrastruktur-polkam',
    label: 'Infrastruktur, Politik & Keamanan',
    icon: Building2,
  },
] as const;

const DRAWER_SECONDARY = [
  { href: '/pdrb-lapangan-usaha', label: 'PDRB Lapangan Usaha', icon: BarChart3 },
  { href: '/pdrb-pengeluaran', label: 'PDRB Pengeluaran', icon: PieChart },
  { href: '/data', label: 'Penjelajah Data (Semua Indikator)', icon: Database },
  { href: '/glosarium', label: 'Glosarium Istilah', icon: BookOpen },
  { href: '/metodologi', label: 'Metodologi & Rumus', icon: FileText },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      <header className="no-print bg-surface/95 sticky top-0 z-30 border-b border-border backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-3 px-4 md:h-16 md:px-6 lg:px-8">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
          >
            <span
              className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground"
              aria-hidden="true"
            >
              S
            </span>
            <span className="flex flex-col leading-tight">
              <span className="text-base font-bold tracking-tight text-text-primary">SINERGI</span>
              <span className="hidden text-[11px] text-text-muted sm:inline">
                Indikator Strategis BPS
              </span>
            </span>
          </Link>

          <nav aria-label="Navigasi utama" className="hidden items-center gap-0.5 lg:flex">
            {DESKTOP_NAV.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'whitespace-nowrap rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]',
                    active
                      ? 'bg-primary-subtle text-primary'
                      : 'text-text-secondary hover:bg-surface-alt hover:text-text-primary',
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/cari"
              aria-label="Cari dataset dan glosarium"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-border-strong bg-surface px-3 text-xs font-medium text-text-secondary transition-colors hover:bg-surface-alt hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Cari</span>
            </Link>

            <div className="hidden sm:block">
              <ThemeToggle />
            </div>

            <div className="lg:hidden">
              <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
                <DialogTrigger asChild>
                  <button
                    type="button"
                    aria-label="Buka menu navigasi lainnya"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border-strong bg-surface text-text-primary hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
                  >
                    <Menu className="h-5 w-5" aria-hidden="true" />
                  </button>
                </DialogTrigger>
                <DialogContent sheetOnMobile className="max-h-[85vh] overflow-y-auto">
                  <DialogTitle>Menu Portal SINERGI</DialogTitle>
                  <DialogDescription>
                    Jelajahi 6 bidang tematik indikator BPS, modul PDRB, katalog data, dan
                    glosarium.
                  </DialogDescription>

                  <nav aria-label="Menu bidang seluler" className="mt-4 space-y-4">
                    <div>
                      <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                        Bidang Tematik
                      </p>
                      <div className="flex flex-col gap-0.5">
                        {DRAWER_DOMAINS.map((item) => {
                          const Icon = item.icon;
                          const active = isActive(item.href);
                          return (
                            <Link
                              key={item.href}
                              href={item.href}
                              onClick={() => setDrawerOpen(false)}
                              aria-current={active ? 'page' : undefined}
                              className={cn(
                                'flex min-h-[44px] items-center gap-3 rounded-md px-3 text-sm font-medium',
                                active
                                  ? 'bg-primary-subtle text-primary'
                                  : 'text-text-primary hover:bg-surface-alt',
                              )}
                            >
                              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                              {item.label}
                            </Link>
                          );
                        })}
                      </div>
                    </div>

                    <div className="border-t border-border pt-3">
                      <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                        Modul &amp; Referensi
                      </p>
                      <div className="flex flex-col gap-0.5">
                        {DRAWER_SECONDARY.map((item) => {
                          const Icon = item.icon;
                          const active = isActive(item.href);
                          return (
                            <Link
                              key={item.href}
                              href={item.href}
                              onClick={() => setDrawerOpen(false)}
                              aria-current={active ? 'page' : undefined}
                              className={cn(
                                'flex min-h-[44px] items-center gap-3 rounded-md px-3 text-sm font-medium',
                                active
                                  ? 'bg-primary-subtle text-primary'
                                  : 'text-text-primary hover:bg-surface-alt',
                              )}
                            >
                              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                              {item.label}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  </nav>

                  <div className="mt-4 flex items-center justify-between border-t border-border pt-4">
                    <span className="text-sm font-medium text-text-secondary">Tema Tampilan</span>
                    <ThemeToggle />
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </div>
      </header>

      <nav
        aria-label="Navigasi bawah seluler"
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="grid h-[60px] grid-cols-4">
          {MOBILE_BOTTOM_NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-col items-center justify-center gap-1 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ui-focus-ring)]',
                  active ? 'text-primary' : 'text-text-muted hover:text-text-primary',
                )}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{item.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
