export interface SecurityHeaderEntry {
  key: string;
  value: string;
}

/**
 * Membangun kebijakan Content-Security-Policy ketat (OWASP ASVS L2) yang kompatibel
 * dengan Next.js 15 App Router, font self-hosted, dan canvas/SVG Apache ECharts 5.
 */
export function buildContentSecurityPolicy(apiBaseUrl = ''): string {
  const connectSources = ["'self'"];
  const cleanApi = apiBaseUrl.trim().replace(/\/+$/, '');
  if (cleanApi && /^https?:\/\//i.test(cleanApi)) {
    connectSources.push(cleanApi);
  }

  const directives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSources.join(' ')}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ];
  return directives.join('; ');
}

/** Daftar lengkap security headers untuk seluruh respons publik Next.js (Cloudflare Workers). */
export function buildWebSecurityHeaders(apiBaseUrl = ''): SecurityHeaderEntry[] {
  return [
    { key: 'Content-Security-Policy', value: buildContentSecurityPolicy(apiBaseUrl) },
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'Cross-Origin-Resource-Policy', value: 'same-site' },
  ];
}
