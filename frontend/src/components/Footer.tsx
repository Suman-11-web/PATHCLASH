import React from 'react';
import { Instagram, Mail, Moon, Sun } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { usePwaStore } from '../stores/usePwaStore';
import { useSettingsStore } from '../stores/useSettingsStore';

export type FooterNavTarget =
  | 'quick_play'
  | 'ranked'
  | 'four_player'
  | 'computer'
  | 'tournaments'
  | 'rankings'
  | 'tutorial'
  | 'puzzles'
  | 'rules'
  | 'faq'
  | 'about'
  | 'changelog'
  | 'privacy'
  | 'terms'
  | 'fair-play'
  | 'contact'
  | 'report';

const FOOTER_TARGET_HREF: Record<FooterNavTarget, string> = {
  quick_play: '/',
  ranked: '/',
  four_player: '/four-player-arena',
  computer: '/play-vs-pathbot',
  tournaments: '/tournaments',
  rankings: '/rankings',
  tutorial: '/how-to-play',
  puzzles: '/puzzles',
  rules: '/rules',
  faq: '/faq',
  about: '/about',
  changelog: '/changelog',
  privacy: '/privacy',
  terms: '/terms',
  'fair-play': '/fair-play',
  contact: '/contact',
  report: '/report',
};

interface FooterProps {
  serverHealthy: boolean | null;
  onNavigate: (target: FooterNavTarget) => void;
}

export const Footer: React.FC<FooterProps> = ({ serverHealthy, onNavigate }) => {
  const { uiTheme, toggleUITheme } = useSettingsStore();
  const isOnline = usePwaStore((s) => s.isOnline);

  const serverLabel = !isOnline
    ? 'Offline Mode'
    : serverHealthy === true
    ? 'Servers Operational'
    : serverHealthy === false
    ? 'Server Unavailable'
    : 'Checking Server…';

  const statusDotClass = !isOnline
    ? 'bg-amber-400'
    : serverHealthy === true
    ? 'bg-[#34D399]'
    : serverHealthy === false
    ? 'bg-red-400'
    : 'bg-slate-400';

  const linkBtn = (label: string, target: FooterNavTarget, testId?: string) => (
    <a
      key={target}
      href={FOOTER_TARGET_HREF[target]}
      data-testid={testId ?? `footer-link-${target}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        onNavigate(target);
      }}
      className="block py-0.5 text-left text-xs text-[var(--pc-text-muted)] transition hover:text-[var(--pc-text)]"
    >
      {label}
    </a>
  );

  return (
    <footer
      data-testid="site-footer"
      className="mt-10 border-t border-[var(--pc-border)] bg-[var(--pc-surface)] pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-0"
    >
      <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        {/* 4-column desktop grid / compact 2-column mobile grid */}
        <div className="grid gap-7 sm:grid-cols-2 lg:grid-cols-[1.35fr_0.95fr_0.95fr_1.15fr] lg:gap-8">
          {/* Column 1: Brand & Positioning */}
          <div className="space-y-3 sm:col-span-2 lg:col-span-1">
            <BrandLogo compact={false} showTagline />
            <p className="max-w-xs text-xs leading-relaxed text-[var(--pc-text-muted)]">
              Free online barricade and path-racing strategy on a 9×9 board. Play 1v1 multiplayer,
              four-player arena, tactical puzzles, and offline against PathBot AI.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href="mailto:sumanofficial.dev@gmail.com"
                data-testid="footer-support-email"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-2.5 py-1.5 text-[11px] font-medium text-[#A78BFA] transition hover:border-[#8B5CF6]/50 hover:text-[var(--pc-text)]"
              >
                <Mail className="h-3.5 w-3.5 shrink-0" />
                <span>sumanofficial.dev@gmail.com</span>
              </a>
              <a
                href="https://instagram.com/__suman._.007"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="footer-support-instagram"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-2.5 py-1.5 text-[11px] font-medium text-[#22D3EE] transition hover:border-[#22D3EE]/50 hover:text-[var(--pc-text)]"
              >
                <Instagram className="h-3.5 w-3.5 shrink-0" />
                <span>@__suman._.007</span>
              </a>
            </div>
          </div>

          {/* Mobile compact 2-col wrapper for Play & Resources; flat columns on lg */}
          <div className="grid grid-cols-2 gap-6 sm:col-span-2 lg:col-span-2 lg:grid-cols-2 lg:gap-8">
            {/* Column 2: Play */}
            <div className="space-y-2.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text)]">
                Play
              </h3>
              <div className="space-y-1.5">
                {linkBtn('Quick Play', 'quick_play')}
                {linkBtn('Ranked Arena', 'ranked')}
                {linkBtn('Four-Player Arena', 'four_player')}
                {linkBtn('Play vs PathBot', 'computer')}
                {linkBtn('Tournaments', 'tournaments')}
                {linkBtn('Rankings', 'rankings')}
              </div>
            </div>

            {/* Column 3: Resources */}
            <div className="space-y-2.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text)]">
                Resources
              </h3>
              <div className="space-y-1.5">
                {linkBtn('How to Play', 'tutorial')}
                {linkBtn('Game Rules', 'rules')}
                {linkBtn('Tactical Puzzles', 'puzzles')}
                {linkBtn('FAQ', 'faq')}
                {linkBtn('About PathClash', 'about')}
                {linkBtn('Changelog', 'changelog')}
              </div>
            </div>
          </div>

          {/* Column 4: Legal & Support */}
          <div className="space-y-2.5 sm:col-span-2 lg:col-span-1">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text)]">
              Legal &amp; Support
            </h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 lg:grid-cols-1">
              {linkBtn('Privacy Policy', 'privacy')}
              {linkBtn('Terms of Service', 'terms')}
              {linkBtn('Fair Play Policy', 'fair-play')}
              {linkBtn('Contact & Feature Requests', 'contact')}
              {linkBtn('Report a Problem', 'report')}
            </div>
          </div>
        </div>

        {/* Bottom Utility Bar */}
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--pc-border)] pt-4 text-[11px] text-[var(--pc-text-muted)]">
          <div className="flex flex-wrap items-center gap-2.5">
            <span>© {new Date().getFullYear()} PathClash</span>
            <span className="font-mono-num rounded-md border border-[var(--pc-border)] bg-[var(--pc-bg)]/50 px-1.5 py-0.5 text-[10px] font-semibold">
              v2.0
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span
              data-testid="footer-server-status"
              className="inline-flex items-center gap-1.5 font-medium"
            >
              <span className={`h-2 w-2 rounded-full ${statusDotClass}`} />
              {serverLabel}
            </span>

            <button
              type="button"
              onClick={toggleUITheme}
              aria-label="Toggle color theme"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pc-text)] transition hover:border-[var(--pc-border-strong)]"
            >
              {uiTheme === 'dark' ? (
                <>
                  <Sun className="h-3 w-3" /> Light
                </>
              ) : (
                <>
                  <Moon className="h-3 w-3" /> Dark
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
};
