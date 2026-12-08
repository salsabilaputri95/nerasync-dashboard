'use client';

import {
  BarChart3,
  BookOpen,
  Database,
  FileText,
  Home,
  Menu,
  PieChart,
  Search,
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

const PRIMARY_NAV = [
  { href: '/', label: 'Beranda', shortLabel: 'Beranda', icon: Home },
  {
    href: '/pdrb-lapangan-usaha',
    label: 'Lapangan Usaha',
    shortLabel: 'Lap. Usaha',
    icon: BarChart3,
  },
  { href: '/pdrb-pengeluaran', label: 'Pengeluaran', shortLabel: 'Pengeluaran', icon: PieChart },
  { href: '/data', label: 'Penjelajah Data', shortLabel: 'Data', icon: Database },
] as const;

const SECONDARY_NAV = [
  { href: '/glosarium', label: 'Glosarium', icon: BookOpen },
  { href: '/metodologi', label: 'Metodologi', icon: FileText },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      <header className="no-print bg-surface/95 sticky top-0 z-30 border-b border-border">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between gap-3 px-4 md:h-16 md:px-6 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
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
                Neraca Wilayah BPS
              </span>
            </span>
          </Link>

          <nav aria-label="Navigasi utama" className="hidden items-center gap-1 lg:flex">
            {[...PRIMARY_NAV, ...SECONDARY_NAV].map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]',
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

          <div className="flex items-center gap-2">
            <Link
              href="/cari"
              aria-label="Cari dataset dan glosarium"
              className="inline-flex h-11 items-center gap-2 rounded-md border border-border-strong bg-surface px-3 text-sm text-text-secondary transition-colors hover:bg-surface-alt hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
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
                    className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-border-strong bg-surface text-text-primary hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ui-focus-ring)]"
                  >
                    <Menu className="h-5 w-5" aria-hidden="true" />
                  </button>
                </DialogTrigger>
                <DialogContent sheetOnMobile>
                  <DialogTitle>Menu SINERGI</DialogTitle>
                  <DialogDescription>
                    Akses cepat halaman publik, kamus istilah, metodologi, dan pengaturan tema.
                  </DialogDescription>
                  <nav aria-label="Menu seluler" className="mt-4 flex flex-col gap-1">
                    {[...PRIMARY_NAV, ...SECONDARY_NAV].map((item) => {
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
                          <Icon className="h-4 w-4" aria-hidden="true" />
                          {item.label}
                        </Link>
                      );
                    })}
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
          {PRIMARY_NAV.map((item) => {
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
