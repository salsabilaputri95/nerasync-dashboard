import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { AppProviders } from '@/components/providers/AppProviders';

import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'SINERGI — Sistem Informasi Neraca Terintegrasi',
    template: '%s · SINERGI BPS',
  },
  description:
    'Platform dashboard analitik publik untuk diseminasi indikator Neraca Wilayah BPS secara interaktif dan terbuka.',
  openGraph: {
    title: 'SINERGI — Sistem Informasi Neraca Terintegrasi',
    description:
      'Dashboard analitik publik indikator PDRB Lapangan Usaha, Pengeluaran, dan Kabupaten/Kota.',
    images: ['/api/og'],
  },
};

const themeInitScript = `
(function(){try{var t=localStorage.getItem('sinergi-theme');var d=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}}catch(e){}})();
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="flex min-h-screen flex-col bg-bg font-sans text-text-primary antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:outline-none focus:ring-2 focus:ring-[var(--ui-focus-ring)]"
        >
          Lewati ke konten utama
        </a>
        <AppProviders>
          <SiteHeader />
          <div className="flex-1">{children}</div>
          <SiteFooter />
        </AppProviders>
      </body>
    </html>
  );
}
