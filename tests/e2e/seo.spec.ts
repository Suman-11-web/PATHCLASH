import { expect, test } from '@playwright/test';

const PUBLIC_ROUTES = [
  { path: '/', titlePart: 'PathClash – Play Free Online Strategy Games', h1Part: 'Every move.' },
  { path: '/how-to-play', titlePart: 'How to Play PathClash', h1Part: '' },
  { path: '/rules', titlePart: 'PathClash Game Rules', h1Part: 'Official PathClash Game Rules' },
  { path: '/faq', titlePart: 'PathClash FAQ', h1Part: 'Frequently Asked Questions' },
  { path: '/about', titlePart: 'About PathClash', h1Part: 'About PathClash' },
  { path: '/changelog', titlePart: 'PathClash Changelog', h1Part: 'PathClash Changelog' },
  { path: '/puzzles', titlePart: 'Tactical Puzzles', h1Part: '' },
  { path: '/rankings', titlePart: 'Global Rankings', h1Part: '' },
  { path: '/tournaments', titlePart: 'Tournaments', h1Part: '' },
];

test.describe('PathClash SEO & Core Web Vitals Verification', () => {
  test('Public routes, static SEO files, crawlable footer anchors, and Desktop/Mobile Core Web Vitals', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __cwv: { cls: number; lcp: number; fcp: number } }).__cwv = {
        cls: 0,
        lcp: 0,
        fcp: 0,
      };
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as Array<PerformanceEntry & { hadRecentInput?: boolean; value?: number }>) {
            if (!entry.hadRecentInput && entry.value) {
              (window as unknown as { __cwv: { cls: number } }).__cwv.cls += entry.value;
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
        new PerformanceObserver((list) => {
          const entries = list.getEntries();
          if (entries.length) {
            (window as unknown as { __cwv: { lcp: number } }).__cwv.lcp = entries[entries.length - 1].startTime;
          }
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.name === 'first-contentful-paint') {
              (window as unknown as { __cwv: { fcp: number } }).__cwv.fcp = entry.startTime;
            }
          }
        }).observe({ type: 'paint', buffered: true });
      } catch {}
    });

    // 1. Desktop & Mobile CWV
    for (const cfg of [
      { label: 'desktop', viewport: { width: 1440, height: 900 } },
      { label: 'mobile', viewport: { width: 390, height: 844 } },
    ]) {
      await page.setViewportSize(cfg.viewport);
      await page.goto('/', { waitUntil: 'networkidle' });
      await page.waitForTimeout(300);

      const metrics = await page.evaluate(() => {
        const cwv = (window as unknown as { __cwv: { cls: number; lcp: number; fcp: number } }).__cwv;
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        return {
          fcpMs: Math.round(cwv.fcp),
          lcpMs: Math.round(cwv.lcp),
          cls: Number(cwv.cls.toFixed(4)),
          domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd) : 0,
          overflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
        };
      });

      console.log(`CWV[${cfg.label}]: ${JSON.stringify(metrics)}`);
      expect(metrics.overflowPx).toBe(0);
      expect(metrics.cls).toBeLessThan(0.1);
      expect(metrics.lcpMs).toBeLessThan(2500);
    }

    // 2. Static SEO endpoints & crawlable footer anchors
    await page.setViewportSize({ width: 1440, height: 900 });
    const sitemapRes = await page.request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapText = await sitemapRes.text();
    expect(sitemapText).toContain('<urlset');
    expect(sitemapText).toContain('/how-to-play');
    expect(sitemapText).toContain('/about');

    const robotsRes = await page.request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    const robotsText = await robotsRes.text();
    expect(robotsText).toContain('Disallow: /admin');
    expect(robotsText).toContain('Sitemap:');

    const ogRes = await page.request.get('/og-image.png');
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()['content-type']).toContain('image/png');

    const footerAnchors = await page.locator('[data-testid="site-footer"] a[href^="/"]').count();
    expect(footerAnchors).toBeGreaterThanOrEqual(12);

    // 3. Public route metadata & JSON-LD
    for (const route of PUBLIC_ROUTES) {
      await page.goto(route.path, { waitUntil: 'networkidle' });
      await expect(page).toHaveTitle(new RegExp(route.titlePart.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

      const meta = await page.evaluate(() => {
        const desc = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
        const canonical = document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
        const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
        const twitterCard = document.querySelector('meta[name="twitter:card"]')?.getAttribute('content') || '';
        const jsonLdRaw = document.getElementById('pc-jsonld')?.textContent || '';
        const jsonLd = jsonLdRaw ? JSON.parse(jsonLdRaw) : [];
        const h1 = document.querySelector('h1')?.textContent?.trim() || '';
        return { desc, canonical, ogImage, twitterCard, jsonLd, h1 };
      });

      expect(meta.desc.length).toBeGreaterThan(40);
      expect(meta.canonical).toContain(route.path === '/' ? '/' : route.path);
      expect(meta.ogImage).toContain('/og-image.png');
      expect(meta.twitterCard).toBe('summary_large_image');
      expect(Array.isArray(meta.jsonLd)).toBe(true);
      expect(meta.jsonLd.length).toBeGreaterThanOrEqual(3);
      if (route.path === '/faq') {
        expect(meta.jsonLd.some((s: { '@type'?: string }) => s['@type'] === 'FAQPage')).toBe(true);
      }
      if (route.h1Part) {
        expect(meta.h1).toContain(route.h1Part);
      }
    }
  });
});
