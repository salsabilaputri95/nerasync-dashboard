import { describe, expect, it } from 'vitest';

import { buildContentSecurityPolicy, buildWebSecurityHeaders } from './headers';

describe('OWASP ASVS L2 HTTP & CSP Security Headers', () => {
  it('builds strict CSP forbidding frames, objects, and external scripts', () => {
    const csp = buildContentSecurityPolicy('https://api.bps.go.id/');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("connect-src 'self' https://api.bps.go.id");
    expect(csp).not.toContain('unsafe-eval');
  });

  it('ignores non-http apiBaseUrl values to prevent CSP injection', () => {
    const csp = buildContentSecurityPolicy('javascript:alert(1)');
    expect(csp).toContain("connect-src 'self';");
    expect(csp).not.toContain('javascript:');
  });

  it('includes HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy, and Permissions-Policy', () => {
    const headers = buildWebSecurityHeaders();
    const map = new Map(headers.map((h) => [h.key, h.value]));

    expect(map.get('Strict-Transport-Security')).toContain('max-age=63072000');
    expect(map.get('X-Content-Type-Options')).toBe('nosniff');
    expect(map.get('X-Frame-Options')).toBe('DENY');
    expect(map.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(map.get('Permissions-Policy')).toContain('camera=()');
    expect(map.get('Cross-Origin-Opener-Policy')).toBe('same-origin');
  });
});
