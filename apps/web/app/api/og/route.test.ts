import { describe, expect, it } from 'vitest';

import { GET } from './route';

describe('GET /api/og dynamic Open Graph SVG generator', () => {
  it('renders XML-escaped SVG with cache headers', async () => {
    const res = await GET(
      new Request(
        'https://sinergi.test/api/og?title=PDRB%20%3Cscript%3E&subtitle=Sulawesi%20Selatan&period=2025-TW2',
      ),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/svg+xml');
    expect(res.headers.get('cache-control')).toContain('s-maxage=86400');

    const body = await res.text();
    expect(body).not.toContain('<script>');
    expect(body).toContain('&lt;script&gt;');
    expect(body).toContain('2025-TW2');
  });

  it('rejects overly long title parameters with 400', async () => {
    const tooLong = 'A'.repeat(120);
    const res = await GET(new Request(`https://sinergi.test/api/og?title=${tooLong}`));
    expect(res.status).toBe(400);
  });
});
