import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const PUBLIC_ROUTES = [
  '/',
  '/pdrb-lapangan-usaha',
  '/pdrb-pengeluaran',
  '/data',
  '/data/pdrb-kabkota-sulsel',
  '/glosarium',
  '/metodologi',
  '/cari',
];

test.describe('SINERGI Public Portal E2E, Responsive, Security & WCAG 2.1 AA', () => {
  for (const route of PUBLIC_ROUTES) {
    test(`route ${route} renders 200 without horizontal overflow and 0 Serious/Critical axe-core violations`, async ({
      page,
    }) => {
      const response = await page.goto(route, { waitUntil: 'load' });
      expect(response?.status()).toBe(200);
      await expect(page.locator('main#main-content')).toBeVisible();
      await expect(page.locator('main#main-content h1').first()).toBeVisible();

      // Verifikasi hardening security headers pada respons HTML
      const headers = response?.headers() ?? {};
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['x-frame-options']).toBe('DENY');
      expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");

      // Verifikasi tidak ada overflow horizontal pada viewport 360px maupun 1440px
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);

      // Audit WCAG 2.1 AA (axe-core): 0 pelanggaran Serious atau Critical
      const accessibilityScan = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();

      const blockingViolations = accessibilityScan.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(blockingViolations).toEqual([]);
    });
  }

  test('anti-enumeration: /admin and unknown dataset return uniform 404', async ({ request }) => {
    const adminRes = await request.get('/admin');
    expect(adminRes.status()).toBe(404);

    const hiddenRes = await request.get('/data/dataset-tidak-ada-atau-draft');
    expect(hiddenRes.status()).toBe(404);
  });

  test('keyboard skip-link, Light/Dark theme toggle, and glossary search work cleanly', async ({
    page,
  }) => {
    await page.goto('/glosarium', { waitUntil: 'load' });
    await expect(page.locator('main#main-content')).toBeVisible();

    // Skip-link menjadi fokus pertama via keyboard Tab
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Lewati ke konten utama' })).toBeFocused();

    // Saring glosarium ADHK
    const searchInput = page.getByLabel('Saring istilah statistik');
    await searchInput.fill('ADHK');
    await expect(page.getByText('Atas Dasar Harga Konstan')).toBeVisible();

    // Toggle Dark mode pada desktop
    const themeBtn = page.getByRole('button', { name: /Alihkan ke mode/i }).first();
    if (await themeBtn.isVisible()) {
      await themeBtn.click();
      await expect(page.locator('html')).toHaveClass(/dark/);
      await themeBtn.click();
      await expect(page.locator('html')).not.toHaveClass(/dark/);
    }
  });
});
