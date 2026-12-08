const MAX_TITLE_LEN = 90;
const MAX_SUBTITLE_LEN = 120;
const MAX_PERIOD_LEN = 32;

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeParam(raw: string | null, maxLen: number): string | null {
  if (raw === null) {
    return '';
  }
  const trimmed = raw.trim();
  if (trimmed.length > maxLen) {
    return null;
  }
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Menghasilkan gambar pratinjau Open Graph SVG ringan untuk tautan publik SINERGI
 * tanpa ketergantungan font biner berat (ramah batas 128 MB RAM Cloudflare Workers).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const title = sanitizeParam(searchParams.get('title'), MAX_TITLE_LEN);
  const subtitle = sanitizeParam(searchParams.get('subtitle'), MAX_SUBTITLE_LEN);
  const period = sanitizeParam(searchParams.get('period'), MAX_PERIOD_LEN);

  if (title === null || subtitle === null || period === null) {
    return new Response(
      JSON.stringify({
        type: 'https://sinergi.internal/errors/INVALID_OG_PARAMS',
        title: 'Bad Request',
        status: 400,
        detail:
          'Parameter teks Open Graph melebihi batas panjang atau mengandung karakter terlarang.',
        instance: '/api/og',
      }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/problem+json; charset=utf-8' },
      },
    );
  }

  const safeTitle = escapeXml(title || 'SINERGI — Sistem Informasi Neraca Terintegrasi');
  const safeSubtitle = escapeXml(
    subtitle || 'Dashboard Analitik Publik Indikator PDRB Lapangan Usaha & Pengeluaran',
  );
  const safePeriod = escapeXml(period || 'Data Terbuka BPS');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${safeTitle}">
  <rect width="1200" height="630" fill="#F8FAFC"/>
  <rect x="0" y="0" width="1200" height="14" fill="#004A8F"/>
  <rect x="0" y="14" width="400" height="6" fill="#15803D"/>
  <rect x="400" y="14" width="220" height="6" fill="#C2410C"/>
  <rect x="72" y="74" width="220" height="40" rx="20" fill="#EFF6FF"/>
  <text x="182" y="100" text-anchor="middle" font-family="Inter, system-ui, sans-serif" font-size="18" font-weight="700" fill="#004A8F">${safePeriod}</text>
  <text x="72" y="210" font-family="Inter, system-ui, sans-serif" font-size="48" font-weight="700" fill="#0F172A">${safeTitle}</text>
  <text x="72" y="274" font-family="Inter, system-ui, sans-serif" font-size="26" font-weight="400" fill="#334155">${safeSubtitle}</text>
  <line x1="72" y1="510" x2="1128" y2="510" stroke="#CBD5E1" stroke-width="2"/>
  <text x="72" y="562" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="700" fill="#004A8F">SINERGI</text>
  <text x="190" y="562" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="400" fill="#64748B">Badan Pusat Statistik · Portal Diseminasi Neraca Wilayah</text>
</svg>`;

  return new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
