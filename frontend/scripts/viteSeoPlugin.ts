import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import {
  BRAND_NAME,
  BRAND_TAGLINE,
  DEFAULT_SITE_URL,
  OG_IMAGE_PATH,
  PUBLIC_SITEMAP_SLUGS,
  SEO_ROUTES,
  buildStructuredData,
  type SeoRouteMeta,
} from '../src/seo/seoConfig';

const SITEMAP_NS = ['http:/', '/www.sitemaps.org/schemas/sitemap/0.9'].join('');

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderSeoHead(
  route: SeoRouteMeta,
  siteUrl: string,
  verificationCode: string,
  robots = 'index, follow, max-image-preview:large, max-snippet:-1'
): string {
  const canonicalUrl = route.path === '/' ? `${siteUrl}/` : `${siteUrl}${route.path}`;
  const ogImageUrl = `${siteUrl}${OG_IMAGE_PATH}`;
  const jsonLd = buildStructuredData(route, siteUrl);
  const jsonLdString = JSON.stringify(jsonLd);
  JSON.parse(jsonLdString);

  const lines = [
    `<title>${escapeHtml(route.title)}</title>`,
    `<meta name="description" content="${escapeHtml(route.description)}" />`,
    `<meta name="keywords" content="${escapeHtml(route.keywords.join(', '))}" />`,
    `<meta name="robots" content="${escapeHtml(robots)}" />`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    ...(verificationCode
      ? [`<meta name="google-site-verification" content="${escapeHtml(verificationCode)}" />`]
      : []),
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${escapeHtml(BRAND_NAME)}" />`,
    `<meta property="og:title" content="${escapeHtml(route.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(route.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImageUrl)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="PathClash — Free online barricade and path-racing strategy board game" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(route.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(route.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />`,
    `<script id="pc-jsonld" type="application/ld+json">${jsonLdString}</script>`,
  ];
  return lines.join('\n    ');
}

function renderStaticBody(route: SeoRouteMeta): string {
  const navLinks = [
    ['/', 'Home'],
    ['/how-to-play', 'How to Play'],
    ['/rules', 'Game Rules'],
    ['/play-vs-pathbot', 'Play vs PathBot'],
    ['/four-player-arena', 'Four-Player Arena'],
    ['/puzzles', 'Tactical Puzzles'],
    ['/rankings', 'Rankings'],
    ['/tournaments', 'Tournaments'],
    ['/faq', 'FAQ'],
    ['/about', 'About PathClash'],
    ['/changelog', 'Changelog'],
  ]
    .map(([href, label]) => `<a href="${href}">${escapeHtml(label)}</a>`)
    .join(' · ');

  const highlightsHtml =
    route.highlights.length > 0
      ? `<ul>${route.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}</ul>`
      : '';

  return `<main data-prerendered="${escapeHtml(route.slug)}" style="max-width:840px;margin:0 auto;padding:48px 24px;font-family:Inter,system-ui,sans-serif;color:#f8fafc;line-height:1.6">
      <header>
        <p style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#a78bfa;font-weight:700">${escapeHtml(BRAND_NAME)} · ${escapeHtml(BRAND_TAGLINE)}</p>
        <h1 style="font-size:32px;font-weight:900;margin:8px 0 14px">${escapeHtml(route.h1)}</h1>
      </header>
      <p style="color:#cbd5e1;font-size:16px;margin-bottom:18px">${escapeHtml(route.summary)}</p>
      ${highlightsHtml}
      <nav aria-label="Primary PathClash pages" style="margin-top:24px;font-size:13px;color:#94a3b8">${navLinks}</nav>
    </main>`;
}

function injectIntoTemplate(templateHtml: string, headMarkup: string, bodyMarkup: string): string {
  let out = templateHtml;
  out = out.replace(/<title>[\s\S]*?<\/title>/, '');
  out = out.replace(/<meta\s+name="description"[\s\S]*?\/>/g, '');
  out = out.replace(/<meta\s+name="robots"[\s\S]*?\/>/g, '');
  out = out.replace(/<meta\s+property="og:[^"]+"[\s\S]*?\/>/g, '');
  out = out.replace(/<meta\s+name="twitter:[^"]+"[\s\S]*?\/>/g, '');
  out = out.replace(/<link\s+rel="canonical"[\s\S]*?\/>/g, '');
  out = out.replace('</head>', `    ${headMarkup}\n  </head>`);
  out = out.replace('<div id="root"></div>', `<div id="root">${bodyMarkup}</div>`);
  return out;
}

function buildSitemapXml(siteUrl: string): string {
  const lastmod = new Date().toISOString().slice(0, 10);
  const urlEntries = PUBLIC_SITEMAP_SLUGS.map((slug) => {
    const route = SEO_ROUTES[slug];
    const loc = route.path === '/' ? `${siteUrl}/` : `${siteUrl}${route.path}`;
    return [
      '  <url>',
      `    <loc>${escapeHtml(loc)}</loc>`,
      `    <lastmod>${lastmod}</lastmod>`,
      `    <changefreq>${route.changefreq}</changefreq>`,
      `    <priority>${route.priority}</priority>`,
      '  </url>',
    ].join('\n');
  }).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="${SITEMAP_NS}">
${urlEntries}
</urlset>
`;
}

function buildRobotsTxt(siteUrl: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /admin',
    'Disallow: /settings',
    'Disallow: /profile',
    'Disallow: /studio',
    'Disallow: /room',
    'Disallow: /match',
    'Disallow: /replay',
    'Disallow: /report',
    'Disallow: /*?match=',
    'Disallow: /*?join=',
    'Disallow: /*?replay=',
    '',
    `Sitemap: ${siteUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

export function pathclashSeoPlugin(): Plugin {
  let rootDir = '';
  let outDir = 'dist';
  let siteUrl = DEFAULT_SITE_URL;
  let verificationCode = '';

  return {
    name: 'pathclash-seo-prerender',
    apply: 'build',
    configResolved(config) {
      rootDir = config.root;
      outDir = config.build.outDir;
      const rawUrl = config.env?.VITE_SITE_URL || DEFAULT_SITE_URL;
      siteUrl = String(rawUrl).replace(/\/+$/, '');
      verificationCode = String(config.env?.VITE_GOOGLE_SITE_VERIFICATION || '').trim();
    },
    closeBundle() {
      const distDir = path.resolve(rootDir, outDir);
      const publicDir = path.resolve(rootDir, 'public');
      const templatePath = path.join(distDir, 'index.html');
      if (!fs.existsSync(templatePath)) return;

      const baseTemplate = fs.readFileSync(templatePath, 'utf8');

      for (const slug of PUBLIC_SITEMAP_SLUGS) {
        const route = SEO_ROUTES[slug];
        const html = injectIntoTemplate(
          baseTemplate,
          renderSeoHead(route, siteUrl, verificationCode),
          renderStaticBody(route)
        );
        if (route.path === '/') {
          fs.writeFileSync(templatePath, html, 'utf8');
        } else {
          const routeDir = path.join(distDir, route.path.replace(/^\/+/, ''));
          fs.mkdirSync(routeDir, { recursive: true });
          fs.writeFileSync(path.join(routeDir, 'index.html'), html, 'utf8');
        }
      }

      const notFoundRoute: SeoRouteMeta = {
        ...SEO_ROUTES.home,
        path: '/',
        title: 'Page Not Found | PathClash',
        description:
          'The requested PathClash page could not be found. Return to the PathClash strategy lobby.',
        keywords: ['PathClash'],
        breadcrumbLabel: 'Not Found',
        indexable: false,
        h1: 'Page Not Found',
        summary:
          'This PathClash URL does not exist or is no longer active. Return to the main lobby to start a match.',
        highlights: [],
      };
      const notFoundHtml = injectIntoTemplate(
        baseTemplate,
        renderSeoHead(notFoundRoute, siteUrl, verificationCode, 'noindex, nofollow'),
        renderStaticBody(notFoundRoute)
      );
      fs.writeFileSync(path.join(distDir, '404.html'), notFoundHtml, 'utf8');

      const sitemapXml = buildSitemapXml(siteUrl);
      const robotsTxt = buildRobotsTxt(siteUrl);
      fs.writeFileSync(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf8');
      fs.writeFileSync(path.join(distDir, 'robots.txt'), robotsTxt, 'utf8');
      fs.writeFileSync(path.join(publicDir, 'sitemap.xml'), sitemapXml, 'utf8');
      fs.writeFileSync(path.join(publicDir, 'robots.txt'), robotsTxt, 'utf8');
    },
  };
}
