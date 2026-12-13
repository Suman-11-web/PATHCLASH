export type PublicSeoSlug =
  | 'home'
  | 'how-to-play'
  | 'rules'
  | 'play-vs-pathbot'
  | 'four-player-arena'
  | 'puzzles'
  | 'rankings'
  | 'tournaments'
  | 'faq'
  | 'about'
  | 'changelog'
  | 'privacy'
  | 'terms'
  | 'fair-play'
  | 'contact';

export interface SeoRouteMeta {
  slug: PublicSeoSlug;
  path: string;
  title: string;
  description: string;
  keywords: string[];
  breadcrumbLabel: string;
  indexable: boolean;
  priority: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  h1: string;
  summary: string;
  highlights: string[];
}

export const DEFAULT_SITE_URL = 'https://pathclashgame.vercel.app';

export function getSiteUrl(): string {
  const raw =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_SITE_URL) ||
    DEFAULT_SITE_URL;
  return raw.replace(/\/+$/, '');
}

export function getGoogleVerificationToken(): string | null {
  const raw =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
          ?.VITE_GOOGLE_SITE_VERIFICATION
      : undefined;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

export const BRAND_NAME = 'PathClash';
export const BRAND_TAGLINE = 'Every move matters.';
export const OG_IMAGE_PATH = '/og-image.png';

export const SEO_ROUTES: Record<PublicSeoSlug, SeoRouteMeta> = {
  home: {
    slug: 'home',
    path: '/',
    title: 'PathClash – Play Free Online Strategy Games',
    description:
      'Play PathClash, a free online strategy board game. Challenge friends, compete in multiplayer matches, solve tactical puzzles and master PathBot AI.',
    keywords: [
      'PathClash',
      'barricade game web',
      'barricade web game',
      'PathClash barricade game',
      'free online strategy game',
      'online multiplayer board game',
      'tactical strategy game',
      'path-racing board game',
      'play board games with friends',
      'four-player strategy game',
      'strategy game against AI',
      'offline strategy game',
      'tactical puzzle game',
      'browser-based strategy game',
    ],
    breadcrumbLabel: 'Home',
    indexable: true,
    priority: '1.0',
    changefreq: 'daily',
    h1: 'PathClash — Free Online Barricade & Path-Racing Strategy Game',
    summary:
      'PathClash is a free browser-based barricade strategy game on a 9×9 grid. Race your pawn to the opposite edge while placing tactical walls to lengthen your opponent’s path. Play online 1v1, four-player arena, tactical puzzles, or offline against PathBot AI.',
    highlights: [
      'Instant 1v1 Quick Play and Elo-rated Ranked Arena in your browser',
      'Four-Player Arena with four starting edges and five barricades per player',
      'Play offline or online against five adaptive PathBot AI difficulty tiers',
      'Private friend rooms with shareable invite codes and daily tactical puzzles',
    ],
  },
  'how-to-play': {
    slug: 'how-to-play',
    path: '/how-to-play',
    title: 'How to Play PathClash – Barricade Strategy Game Tutorial',
    description:
      'Learn how to play PathClash in 60 seconds. Master pawn movement, face-to-face jumps, tactical wall placement and shortest-path strategy.',
    keywords: [
      'how to play PathClash',
      'barricade game tutorial',
      'path-racing board game guide',
      'tactical strategy game tutorial',
      'browser-based strategy game',
    ],
    breadcrumbLabel: 'How to Play',
    indexable: true,
    priority: '0.9',
    changefreq: 'monthly',
    h1: 'How to Play PathClash',
    summary:
      'Step-by-step interactive guide to PathClash: move your pawn one square per turn, leap over adjacent rivals, place horizontal or vertical barricades, and keep at least one legal path open to every player’s goal edge.',
    highlights: [
      'Move one orthogonal square or jump over an adjacent pawn',
      'Spend your turn placing a two-cell horizontal or vertical barricade',
      'Every player must always retain at least one valid path to their goal',
    ],
  },
  rules: {
    slug: 'rules',
    path: '/rules',
    title: 'PathClash Game Rules – Official Barricade & Movement Rules',
    description:
      'Read the official PathClash rules for 2-player and 4-player barricade matches, diagonal jumps, BFS path validation and timed play.',
    keywords: [
      'PathClash rules',
      'barricade board game rules',
      'four-player strategy game rules',
      'path-racing board game',
    ],
    breadcrumbLabel: 'Game Rules',
    indexable: true,
    priority: '0.8',
    changefreq: 'monthly',
    h1: 'Official PathClash Game Rules',
    summary:
      'Authoritative rules enforced identically by the PathClash TypeScript client and Python server: 9×9 board geometry, orthogonal movement, jumping and diagonal sidesteps, BFS shortest-path wall legality, and 4-player elimination rules.',
    highlights: [
      'Standard 9×9 board with 10 walls per player in 1v1 and 5 walls in 4-player',
      'BFS legality guarantee ensures no player can ever be completely trapped',
      'Server-authoritative clocks and move validation for competitive online play',
    ],
  },
  'play-vs-pathbot': {
    slug: 'play-vs-pathbot',
    path: '/play-vs-pathbot',
    title: 'Play vs PathBot AI – Free Offline & Online Strategy Game',
    description:
      'Challenge PathBot AI across 5 adaptive skill tiers in PathClash. Practice barricade openings and endgame tactics online or 100% offline.',
    keywords: [
      'strategy game against AI',
      'offline strategy game',
      'barricade game against AI',
      'PathBot AI',
      'free online strategy game',
    ],
    breadcrumbLabel: 'Play vs PathBot',
    indexable: true,
    priority: '0.9',
    changefreq: 'weekly',
    h1: 'Play PathClash vs PathBot AI',
    summary:
      'Train against five distinct PathBot AI tiers—from Beginner to Expert iterative-deepening search. Works instantly in your browser and 100% offline as a Progressive Web App with automatic save recovery.',
    highlights: [
      'Five calibrated AI levels: Beginner, Casual, Intermediate, Advanced, Expert',
      'Runs locally in a Web Worker so gameplay stays smooth and responsive',
      'Works completely offline with IndexedDB auto-save and replay analysis',
    ],
  },
  'four-player-arena': {
    slug: 'four-player-arena',
    path: '/four-player-arena',
    title: 'Four-Player Arena – 4P Online Barricade Strategy Game | PathClash',
    description:
      'Compete from all four edges in PathClash Four-Player Arena. Place tactical barricades against three rivals online or locally with PathBot.',
    keywords: [
      'four-player strategy game',
      '4 player barricade web game',
      'online multiplayer board game',
      'play board games with friends',
    ],
    breadcrumbLabel: 'Four-Player Arena',
    indexable: true,
    priority: '0.9',
    changefreq: 'weekly',
    h1: 'PathClash Four-Player Arena',
    summary:
      'Four players start from South, North, West, and East with five walls each. Every barricade reshapes the race for three opponents at once—host an online 4P room or play locally with a mix of friends and PathBot seats.',
    highlights: [
      'Four distinct starting edges and goal lines on a shared 9×9 tactical grid',
      'Online public or private 4P rooms with automatic host migration',
      'Local 4P pass-and-play with configurable human and PathBot seats',
    ],
  },
  puzzles: {
    slug: 'puzzles',
    path: '/puzzles',
    title: 'Tactical Puzzles – Daily Barricade Strategy Drills | PathClash',
    description:
      'Solve curated and procedural barricade puzzles in PathClash. Find winning walls, tempo jumps and shortest-path refutations every day.',
    keywords: [
      'tactical puzzle game',
      'barricade strategy puzzles',
      'daily strategy puzzle',
      'PathClash puzzles',
    ],
    breadcrumbLabel: 'Tactical Puzzles',
    indexable: true,
    priority: '0.8',
    changefreq: 'daily',
    h1: 'PathClash Tactical Puzzles',
    summary:
      'Sharpen your barricade reading with curated tactical drills and procedural daily puzzles. Every solution is verified live by the PathClash engine.',
    highlights: [
      'Engine-verified winning wall placements and tempo jumps',
      'Daily tactical challenge streaks and progressive difficulty tiers',
      'Interactive hints when you want a nudge without spoiling the full line',
    ],
  },
  rankings: {
    slug: 'rankings',
    path: '/rankings',
    title: 'Global Rankings & Leaderboard – PathClash Competitive Arena',
    description:
      'View the PathClash global Elo leaderboard, seasonal divisions and top barricade strategists competing in ranked online matches.',
    keywords: [
      'PathClash rankings',
      'strategy game leaderboard',
      'online multiplayer board game rankings',
    ],
    breadcrumbLabel: 'Rankings',
    indexable: true,
    priority: '0.7',
    changefreq: 'daily',
    h1: 'PathClash Global Rankings',
    summary:
      'Track seasonal divisions and top-rated PathClash players across competitive 1v1 and four-player barricade matches.',
    highlights: [
      'Live Elo-rated leaderboard with transparent division tiers',
      'Privacy-preserving public rankings showing display names and points only',
    ],
  },
  tournaments: {
    slug: 'tournaments',
    path: '/tournaments',
    title: 'Free Online Strategy Tournaments & Brackets | PathClash',
    description:
      'Join free-entry PathClash barricade strategy tournaments. Compete in live elimination brackets against players worldwide in your browser.',
    keywords: [
      'online strategy tournaments',
      'free board game brackets',
      'PathClash tournaments',
      'online multiplayer board game',
    ],
    breadcrumbLabel: 'Tournaments',
    indexable: true,
    priority: '0.8',
    changefreq: 'daily',
    h1: 'PathClash Free-Entry Tournaments',
    summary:
      'Create or join free-entry PathClash brackets with automated pairings, live round progression, and zero wagering or fees.',
    highlights: [
      '100% free-entry competitive brackets for browser players',
      'Automated round pairings and server-validated match results',
    ],
  },
  faq: {
    slug: 'faq',
    path: '/faq',
    title: 'PathClash FAQ – Accounts, Offline Play & Barricade Rules',
    description:
      'Answers to common questions about PathClash: guest and permanent accounts, offline PathBot play, server validation and fair play.',
    keywords: [
      'PathClash FAQ',
      'barricade web game help',
      'offline strategy game FAQ',
    ],
    breadcrumbLabel: 'FAQ',
    indexable: true,
    priority: '0.7',
    changefreq: 'monthly',
    h1: 'PathClash Frequently Asked Questions',
    summary:
      'Everything you need to know about playing PathClash in your browser—guest play, permanent email accounts, offline PWA mode, authoritative move checks, and fair play.',
    highlights: [
      'Instant guest play with optional permanent email account upgrade',
      'Full offline PathBot and local 2P/4P support via Progressive Web App caching',
      'Server-side move and clock validation for every online match',
    ],
  },
  about: {
    slug: 'about',
    path: '/about',
    title: 'About PathClash – Modern Browser Barricade Strategy Game',
    description:
      'Discover the design behind PathClash: a fast, fair, browser-based barricade and path-racing strategy game built for desktop and mobile.',
    keywords: [
      'About PathClash',
      'barricade game web',
      'browser-based strategy game',
      'path-racing board game',
    ],
    breadcrumbLabel: 'About PathClash',
    indexable: true,
    priority: '0.7',
    changefreq: 'monthly',
    h1: 'About PathClash',
    summary:
      'PathClash is a modern browser-based barricade and path-racing strategy game crafted for instant play on desktop and mobile—combining server-authoritative multiplayer, PathBot AI, tactical puzzles, and Replay Studio analysis.',
    highlights: [
      'Built for zero-friction competitive play in any modern web browser',
      'Dual TypeScript and Python engine parity for fair online and offline play',
      '100% free to play with no ads, pay-to-win mechanics, or downloads required',
    ],
  },
  changelog: {
    slug: 'changelog',
    path: '/changelog',
    title: 'PathClash Changelog – Latest Updates & Engine Releases',
    description:
      'Track the latest PathClash updates, UI improvements, PathBot AI upgrades, touch wall placement enhancements and multiplayer releases.',
    keywords: ['PathClash changelog', 'PathClash updates', 'barricade web game updates'],
    breadcrumbLabel: 'Changelog',
    indexable: true,
    priority: '0.6',
    changefreq: 'weekly',
    h1: 'PathClash Changelog',
    summary:
      'Release notes covering the Midnight Navy gaming UI transformation, instant touch and mouse wall placement, PathBot AI 2.0, Replay Studio, and multiplayer reliability.',
    highlights: [
      'Midnight Navy competitive UI and isometric 3D tactical board artwork',
      'Immediate desktop mouse and mobile touch wall placement',
      'PathBot AI 2.0, Replay Studio analysis, and multi-process concurrency hardening',
    ],
  },
  privacy: {
    slug: 'privacy',
    path: '/privacy',
    title: 'Privacy Policy | PathClash',
    description: 'How PathClash handles player display names, sessions, local storage and replay privacy.',
    keywords: ['PathClash privacy policy'],
    breadcrumbLabel: 'Privacy Policy',
    indexable: true,
    priority: '0.3',
    changefreq: 'monthly',
    h1: 'PathClash Privacy Policy',
    summary:
      'PathClash stores only the minimal data required for multiplayer matches, puzzles, tournaments, and player profiles, with zero third-party ad trackers.',
    highlights: [],
  },
  terms: {
    slug: 'terms',
    path: '/terms',
    title: 'Terms of Service | PathClash',
    description: 'Terms of Service for playing PathClash online strategy games and free-entry tournaments.',
    keywords: ['PathClash terms of service'],
    breadcrumbLabel: 'Terms of Service',
    indexable: true,
    priority: '0.3',
    changefreq: 'monthly',
    h1: 'PathClash Terms of Service',
    summary:
      'PathClash is a free-to-play strategy game platform with free-entry tournaments and zero wagering.',
    highlights: [],
  },
  'fair-play': {
    slug: 'fair-play',
    path: '/fair-play',
    title: 'Fair Play Policy | PathClash',
    description: 'Competitive integrity, server-authoritative move validation and fair play rules on PathClash.',
    keywords: ['PathClash fair play'],
    breadcrumbLabel: 'Fair Play Policy',
    indexable: true,
    priority: '0.4',
    changefreq: 'monthly',
    h1: 'PathClash Fair Play Policy',
    summary:
      'All online moves and clocks are validated server-side and built-in AI analysis is locked during active matches.',
    highlights: [],
  },
  contact: {
    slug: 'contact',
    path: '/contact',
    title: 'Contact & Feature Requests | PathClash',
    description: 'Contact the PathClash developer for support, bug reports or new feature suggestions.',
    keywords: ['contact PathClash', 'PathClash support'],
    breadcrumbLabel: 'Contact',
    indexable: true,
    priority: '0.4',
    changefreq: 'monthly',
    h1: 'Contact PathClash',
    summary: 'Reach the PathClash team directly for bug reports, support, or new feature requests.',
    highlights: [],
  },
};

export const PUBLIC_SITEMAP_SLUGS: PublicSeoSlug[] = [
  'home',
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

export const FAQ_SCHEMA_ITEMS: Array<{ question: string; answer: string }> = [
  {
    question: 'Do I need an account to play PathClash?',
    answer:
      'No. You can start playing immediately as a temporary guest in your browser, or create a permanent email account anytime to preserve your rating and match history across devices.',
  },
  {
    question: 'Can I play PathClash offline?',
    answer:
      'Yes. PathClash is a Progressive Web App. Matches against PathBot AI, local 2-player and 4-player pass-and-play, and the Strategy Sandbox run locally in your browser with automatic save recovery.',
  },
  {
    question: 'How does barricade placement work in PathClash?',
    answer:
      'On your turn you either move your pawn one square or place a two-cell horizontal or vertical barricade. Every barricade is validated using breadth-first search so no player can ever be completely sealed off from their goal edge.',
  },
  {
    question: 'How are online multiplayer matches verified?',
    answer:
      'Every online move, barricade placement, clock tick, and match result is validated server-side by the authoritative PathClash game engine.',
  },
];

export function buildStructuredData(route: SeoRouteMeta, siteUrl: string): Array<Record<string, unknown>> {
  const canonicalUrl = route.path === '/' ? `${siteUrl}/` : `${siteUrl}${route.path}`;
  const ogImageUrl = `${siteUrl}${OG_IMAGE_PATH}`;

  const websiteSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: BRAND_NAME,
    alternateName: ['PathClash Barricade Game', 'PathClash Strategy'],
    url: `${siteUrl}/`,
    description: SEO_ROUTES.home.description,
    inLanguage: 'en',
  };

  const gameSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'VideoGame',
    name: BRAND_NAME,
    alternateName: 'PathClash Barricade Web Game',
    url: `${siteUrl}/`,
    image: ogImageUrl,
    description: SEO_ROUTES.home.description,
    genre: ['Strategy', 'Board Game', 'Tactical Puzzle'],
    gamePlatform: ['Web Browser', 'Desktop Web', 'Mobile Web', 'Progressive Web App'],
    operatingSystem: 'Any (Web Browser)',
    applicationCategory: 'GameApplication',
    playMode: ['SinglePlayer', 'MultiPlayer', 'CoOp'],
    numberOfPlayers: {
      '@type': 'QuantitativeValue',
      minValue: 1,
      maxValue: 4,
    },
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
    },
  };

  const webAppSchema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: BRAND_NAME,
    url: `${siteUrl}/`,
    applicationCategory: 'GameApplication',
    browserRequirements: 'Requires JavaScript and HTML5 support',
    operatingSystem: 'All',
    isAccessibleForFree: true,
    description: SEO_ROUTES.home.description,
    screenshot: ogImageUrl,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
  };

  const graph: Array<Record<string, unknown>> = [websiteSchema, gameSchema, webAppSchema];

  if (route.path !== '/') {
    graph.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: BRAND_NAME,
          item: `${siteUrl}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: route.breadcrumbLabel,
          item: canonicalUrl,
        },
      ],
    });
  }

  if (route.slug === 'faq') {
    graph.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ_SCHEMA_ITEMS.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    });
  }

  return graph;
}
