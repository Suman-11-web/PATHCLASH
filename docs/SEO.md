# PathClash — Technical SEO & Search Discoverability Guide

This document describes PathClash's technical SEO architecture, static prerendering pipeline, structured data, social sharing configuration, and Google Search Console onboarding steps.

## 1. Brand & Canonical Configuration

- **Brand Name:** PathClash
- **Tagline:** Every move matters.
- **Default Production Site URL:** `pathclashgame.vercel.app` (configured via `VITE_SITE_URL` in `frontend/src/seo/seoConfig.ts` and `frontend/scripts/viteSeoPlugin.ts`)
- **Homepage Title:** `PathClash – Play Free Online Strategy Games`
- **Homepage Meta Description:** `Play PathClash, a free online strategy board game. Challenge friends, compete in multiplayer matches, solve tactical puzzles and master PathBot AI.`

### Switching to a Custom Domain Later

When moving to a verified custom domain (for example, `pathclash.thesuman.in`), set one environment variable in Vercel and trigger a new production build:

```env
VITE_SITE_URL=https://your-verified-domain.com
```

Because canonical tags, Open Graph URLs, JSON-LD URLs, `sitemap.xml`, and `robots.txt` are all generated from `VITE_SITE_URL` at build time and runtime, every SEO reference updates automatically without code edits.

---

## 2. Public Indexable Routes & Static Prerendering

During `npm run build`, the Vite plugin (`frontend/scripts/viteSeoPlugin.ts`) generates crawlable static HTML snapshots (`dist/<route>/index.html`), `dist/sitemap.xml`, `dist/robots.txt`, and `dist/404.html` from the single source of truth in `frontend/src/seo/seoConfig.ts`.

| Route | Page | Indexed | Schema Types |
| --- | --- | --- | --- |
| `/` | Homepage / Competitive Lobby | Yes | `WebSite`, `VideoGame`, `WebApplication` |
| `/how-to-play` | Interactive Tutorial | Yes | Core + `BreadcrumbList` |
| `/rules` | Official Game Rules | Yes | Core + `BreadcrumbList` |
| `/play-vs-pathbot` | Play vs PathBot AI | Yes | Core + `BreadcrumbList` |
| `/four-player-arena` | Four-Player Arena | Yes | Core + `BreadcrumbList` |
| `/puzzles` | Tactical Puzzles | Yes | Core + `BreadcrumbList` |
| `/rankings` | Global Elo Rankings | Yes | Core + `BreadcrumbList` |
| `/tournaments` | Free-Entry Tournaments | Yes | Core + `BreadcrumbList` |
| `/faq` | Frequently Asked Questions | Yes | Core + `BreadcrumbList`, `FAQPage` |
| `/about` | About PathClash | Yes | Core + `BreadcrumbList` |
| `/changelog` | Changelog | Yes | Core + `BreadcrumbList` |
| `/privacy` | Privacy Policy | Yes | Core + `BreadcrumbList` |
| `/terms` | Terms of Service | Yes | Core + `BreadcrumbList` |
| `/fair-play` | Fair Play Policy | Yes | Core + `BreadcrumbList` |
| `/contact` | Contact & Feature Requests | Yes | Core + `BreadcrumbList` |

### Non-Public / Excluded Views (`noindex, nofollow`)

The following views are automatically excluded from `sitemap.xml`, disallowed in `robots.txt`, and marked `<meta name="robots" content="noindex, nofollow">` in runtime SEO (`frontend/src/seo/usePageSeo.ts`):

- Active local and online matches (`match`, `online_match`, `?match=...`)
- Private room waiting lobbies and invite links (`room`, `?join=...`)
- Private/shared replays (`replay`, `?replay=...`)
- Player profile editor, Board Studio, Settings, Report form, and Super Admin dashboard
- `404.html` error fallback
- Preview/local deployments (`localhost`, `127.0.0.1`, and non-canonical `*.vercel.app` preview URLs)

---

## 3. Social Sharing (Open Graph & X/Twitter Cards)

- **Preview Asset:** `frontend/public/og-image.png` (`1200×630` PNG, original Midnight Navy artwork with PathClash logo, isometric 9×9 barricade board, violet and cyan pawns, and `Every move matters.`)
- **Regeneration Script:** `node frontend/scripts/generate-og-image.mjs`
- **Metadata:** Every prerendered page and live SPA route emits `og:type`, `og:site_name`, `og:title`, `og:description`, `og:url`, `og:image` (absolute URL), `og:image:width`, `og:image:height`, `og:image:alt`, and `twitter:card="summary_large_image"`.

---

## 4. Vercel Routing, Headers & CSP Compatibility

`frontend/vercel.json` preserves all existing Content-Security-Policy and security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) while ensuring:

- `/sitemap.xml` is served directly with `Content-Type: application/xml; charset=utf-8`
- `/robots.txt` is served directly with `Content-Type: text/plain; charset=utf-8`
- `/og-image.png` is served directly with `Content-Type: image/png`
- All 15 prerendered public routes are served as their static HTML files rather than being overwritten by the SPA catch-all rewrite.

---

## 5. Google Search Console Setup Checklist

Search indexing is not automatic until the live deployment is verified and submitted in Google Search Console.

### Step 1: Add & Verify Property

1. Open Google Search Console and click **Add Property**.
2. Choose **URL prefix** and enter your live production URL (`https://pathclashgame.vercel.app/`), or choose **Domain** if you connect a custom domain later.
3. Select the **HTML tag** verification method and copy only the `content` token value from the tag Google provides.
4. In Vercel → **Project Settings → Environment Variables**, add:
   ```env
   VITE_GOOGLE_SITE_VERIFICATION=<paste-your-google-token>
   ```
5. Trigger a production redeploy on Vercel so `viteSeoPlugin` injects `<meta name="google-site-verification" content="..." />` into every prerendered page.
6. Return to Google Search Console and click **Verify**.

### Step 2: Submit Sitemap

1. In Google Search Console, open **Indexing → Sitemaps**.
2. Enter `sitemap.xml` and click **Submit**.
3. Confirm status updates to **Success** with `15` discovered URLs.

### Step 3: Inspect Key URLs & Request Indexing

Use **URL Inspection** to test live rendering and click **Request Indexing** for high-priority pages:

- `/` (Homepage)
- `/how-to-play`
- `/rules`
- `/play-vs-pathbot`
- `/four-player-arena`
- `/puzzles`
- `/tournaments`
- `/faq`
- `/about`

### Step 4: Ongoing Monitoring

- **Performance → Search results:** Monitor impressions, clicks, CTR, and queries (e.g., `PathClash`, `barricade game web`, `free online strategy game`, `four-player strategy game`).
- **Indexing → Pages:** Verify no unintended crawl errors, soft 404s, or private URLs appear.
- **Experience → Core Web Vitals & Mobile Usability:** Confirm LCP, CLS, and INP remain in the "Good" threshold on both mobile and desktop.
- **Rich Results Test:** Run Google's Rich Results Test on `/` and `/faq` after deployment to confirm `VideoGame`, `WebApplication`, `BreadcrumbList`, and `FAQPage` structured data parse with zero errors.
