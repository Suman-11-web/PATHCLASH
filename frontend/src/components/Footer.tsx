import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { usePwaStore } from '../stores/usePwaStore';
import { useSettingsStore } from '../stores/useSettingsStore';

export type FooterNavTarget =
  | 'quick_play'
  | 'ranked'
  | 'four_player'
  | 'computer'
  | 'tournaments'
  | 'tutorial'
  | 'puzzles'
  | 'rules'
  | 'faq'
  | 'changelog'
  | 'privacy'
  | 'terms'
  | 'fair-play'
  | 'contact'
  | 'report';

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
    ? 'bg-emerald-400'
    : serverHealthy === false
    ? 'bg-red-400'
    : 'bg-slate-400';

  const linkBtn = (label: string, target: FooterNavTarget, testId?: string) => (
    <button
      key={target}
      type="button"
      data-testid={testId ?? `footer-link-${target}`}
      onClick={() => onNavigate(target)}
      className="block text-left text-xs text-[var(--pc-text-muted)] transition hover:text-[var(--pc-text)]"
    >
      {label}
    </button>
  );

  return (
    <footer
      data-testid="site-footer"
      className="mt-10 border-t border-[var(--pc-border)] bg-[var(--pc-surface)] pb-20 lg:pb-0"
    >
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2.5">
            <BrandLogo compact={false} showTagline />
            <p className="max-w-xs text-xs leading-relaxed text-[var(--pc-text-muted)]">
              Competitive path-racing and barricade strategy on a 9×9 board. Play online
              multiplayer, four-player arena, tactical puzzles, and offline against PathBot.
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text)]">
              Play
            </h3>
            <div className="space-y-1.5">
              {linkBtn('Quick Play', 'quick_play')}
              {linkBtn('Ranked Arena', 'ranked')}
              {linkBtn('Four-Player Arena', 'four_player')}
              {linkBtn('Play vs Computer', 'computer')}
              {linkBtn('Tournaments', 'tournaments')}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text)]">
              Resources
            </h3>
            <div className="space-y-1.5">
              {linkBtn('How to Play', 'tutorial')}
              {linkBtn('Game Rules', 'rules')}
              {linkBtn('Tactical Puzzles', 'puzzles')}
              {linkBtn('Frequently Asked Questions', 'faq')}
              {linkBtn('Changelog', 'changelog')}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text)]">
              Legal &amp; Support
            </h3>
            <div className="space-y-1.5">
              {linkBtn('Privacy Policy', 'privacy')}
              {linkBtn('Terms of Service', 'terms')}
              {linkBtn('Fair Play Policy', 'fair-play')}
              {linkBtn('Contact & Feature Requests', 'contact')}
              {linkBtn('Report a Problem', 'report')}
              <a
                href="mailto:sumanofficial.dev@gmail.com"
                data-testid="footer-support-email"
                className="block pt-1 text-xs font-medium text-[#A78BFA] transition hover:underline"
              >
                sumanofficial.dev@gmail.com
              </a>
              <a
                href="https://instagram.com/__suman._.007"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="footer-support-instagram"
                className="block text-xs font-medium text-[#22D3EE] transition hover:underline"
              >
                Instagram: @__suman._.007
              </a>
            </div>
          </div>
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--pc-border)] pt-4 text-[11px] text-[var(--pc-text-muted)]">
          <div className="flex flex-wrap items-center gap-3">
            <span>© {new Date().getFullYear()} PathClash</span>
            <span className="font-mono-num rounded border border-[var(--pc-border)] px-1.5 py-0.5 text-[10px]">
              v2.0
            </span>
          </div>

          <div className="flex items-center gap-3">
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
