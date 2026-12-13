import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(__dirname, '..', 'dist');

const routes = [
  '',
  'how-to-play',
  'rules',
  'play-vs-pathbot',
  'four-player-arena',
  'puzzles',
  'rankings',
  'tournaments',
  'faq',
  'about',
  'changelog',
  'privacy',
  'terms',
  'fair-play',
  'contact',
];

const titles = new Set();
const descs = new Set();
const canonicals = new Set();

for (const r of routes) {
  const f = r ? path.join(dist, r, 'index.html') : path.join(dist, 'index.html');
  if (!fs.existsSync(f)) throw new Error(`Missing ${f}`);
  const html = fs.readFileSync(f, 'utf8');
  const title = (html.match(/<title>(.*?)<\/title>/) || [])[1];
  const desc = (html.match(/<meta name="description" content="(.*?)"/) || [])[1];
  const canon = (html.match(/<link rel="canonical" href="(.*?)"/) || [])[1];
  const ogImg = (html.match(/<meta property="og:image" content="(.*?)"/) || [])[1];
  const jsonLdMatch = html.match(
    /<script id="pc-jsonld" type="application\/ld\+json">([\s\S]*?)<\/script>/
  );
  if (!title || !desc || !canon || !ogImg || !jsonLdMatch) {
    throw new Error(`Missing SEO tags in ${f}`);
  }
  const parsed = JSON.parse(jsonLdMatch[1]);
  if (!Array.isArray(parsed) || parsed.length < 3) {
    throw new Error(`Invalid JSON-LD in ${f}`);
  }
  if (r === 'faq' && !parsed.some((x) => x['@type'] === 'FAQPage')) {
    throw new Error('Missing FAQPage schema on /faq');
  }
  if (r !== '' && !parsed.some((x) => x['@type'] === 'BreadcrumbList')) {
    throw new Error(`Missing BreadcrumbList schema on /${r}`);
  }
  if (html.includes('aggregateRating') || html.includes('reviewCount')) {
    throw new Error(`Fabricated rating found in ${f}`);
  }
  titles.add(title);
  descs.add(desc);
  canonicals.add(canon);
}

const f404 = fs.readFileSync(path.join(dist, '404.html'), 'utf8');
if (!f404.includes('noindex, nofollow')) throw new Error('404.html missing noindex');

const sitemap = fs.readFileSync(path.join(dist, 'sitemap.xml'), 'utf8');
const urlCount = (sitemap.match(/<url>/g) || []).length;
const robots = fs.readFileSync(path.join(dist, 'robots.txt'), 'utf8');

console.log(
  JSON.stringify(
    {
      prerenderedRoutes: routes.length,
      uniqueTitles: titles.size,
      uniqueDescriptions: descs.size,
      uniqueCanonicals: canonicals.size,
      sitemapUrls: urlCount,
      robotsHasSitemap: robots.includes('Sitemap:') && robots.includes('/sitemap.xml'),
      robotsDisallowsPrivate:
        robots.includes('Disallow: /admin') &&
        robots.includes('Disallow: /*?join=') &&
        robots.includes('Disallow: /*?match='),
      notFoundNoindex: f404.includes('noindex, nofollow'),
      ogImageExists: fs.existsSync(path.join(dist, 'og-image.png')),
      ogImageBytes: fs.statSync(path.join(dist, 'og-image.png')).size,
    },
    null,
    2
  )
);
