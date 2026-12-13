import { useEffect } from 'react';
import {
  BRAND_NAME,
  OG_IMAGE_PATH,
  SEO_ROUTES,
  buildStructuredData,
  getGoogleVerificationToken,
  getSiteUrl,
  type PublicSeoSlug,
} from './seoConfig';

interface PageSeoOptions {
  /** Public SEO route slug when on an indexable page, or null for private/app-only views. */
  publicSlug: PublicSeoSlug | null;
  /** Override title for non-public views (e.g., active match, room, settings, admin). */
  privateTitle?: string;
  /** Override description for non-public views. */
  privateDescription?: string;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function upsertJsonLd(data: Array<Record<string, unknown>> | null): void {
  const existing = document.getElementById('pc-jsonld');
  if (!data || data.length === 0) {
    existing?.remove();
    return;
  }
  const script = existing ?? document.createElement('script');
  script.id = 'pc-jsonld';
  script.setAttribute('type', 'application/ld+json');
  script.textContent = JSON.stringify(data.length === 1 ? data[0] : data);
  if (!existing) {
    document.head.appendChild(script);
  }
}

function isPreviewOrLocalHost(siteUrl: string): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) {
    return true;
  }
  try {
    const canonicalHost = new URL(siteUrl).hostname.toLowerCase();
    return host !== canonicalHost && host.endsWith('.vercel.app');
  } catch {
    return false;
  }
}

export function usePageSeo({ publicSlug, privateTitle, privateDescription }: PageSeoOptions): void {
  useEffect(() => {
    const siteUrl = getSiteUrl();
    const ogImageUrl = `${siteUrl}${OG_IMAGE_PATH}`;
    const previewOrLocal = isPreviewOrLocalHost(siteUrl);
    const hasPrivateQuery =
      typeof window !== 'undefined' &&
      (window.location.search.includes('match=') ||
        window.location.search.includes('join=') ||
        window.location.search.includes('replay='));

    const verificationToken = getGoogleVerificationToken();
    if (verificationToken) {
      upsertMeta('name', 'google-site-verification', verificationToken);
    }

    if (publicSlug && !hasPrivateQuery) {
      const route = SEO_ROUTES[publicSlug];
      const canonicalUrl = route.path === '/' ? `${siteUrl}/` : `${siteUrl}${route.path}`;
      const robotsValue =
        !route.indexable || previewOrLocal
          ? 'noindex, nofollow'
          : 'index, follow, max-image-preview:large, max-snippet:-1';

      document.title = route.title;
      upsertMeta('name', 'description', route.description);
      upsertMeta('name', 'robots', robotsValue);
      upsertCanonical(canonicalUrl);

      upsertMeta('property', 'og:type', 'website');
      upsertMeta('property', 'og:site_name', BRAND_NAME);
      upsertMeta('property', 'og:title', route.title);
      upsertMeta('property', 'og:description', route.description);
      upsertMeta('property', 'og:url', canonicalUrl);
      upsertMeta('property', 'og:image', ogImageUrl);
      upsertMeta('property', 'og:image:width', '1200');
      upsertMeta('property', 'og:image:height', '630');
      upsertMeta(
        'property',
        'og:image:alt',
        'PathClash — Free online barricade and path-racing strategy board game'
      );

      upsertMeta('name', 'twitter:card', 'summary_large_image');
      upsertMeta('name', 'twitter:title', route.title);
      upsertMeta('name', 'twitter:description', route.description);
      upsertMeta('name', 'twitter:image', ogImageUrl);

      upsertJsonLd(buildStructuredData(route, siteUrl));
    } else {
      const title = privateTitle ?? `${BRAND_NAME} – Active Session`;
      const description =
        privateDescription ?? 'Play PathClash, a free online barricade strategy board game.';
      document.title = title;
      upsertMeta('name', 'description', description);
      upsertMeta('name', 'robots', 'noindex, nofollow');
      upsertCanonical(`${siteUrl}/`);
      upsertMeta('property', 'og:title', title);
      upsertMeta('property', 'og:description', description);
      upsertMeta('property', 'og:url', `${siteUrl}/`);
      upsertMeta('property', 'og:image', ogImageUrl);
      upsertMeta('name', 'twitter:card', 'summary_large_image');
      upsertMeta('name', 'twitter:title', title);
      upsertMeta('name', 'twitter:description', description);
      upsertMeta('name', 'twitter:image', ogImageUrl);
      upsertJsonLd(null);
    }
  }, [publicSlug, privateTitle, privateDescription]);
}
