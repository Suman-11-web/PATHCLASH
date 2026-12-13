import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Flag,
  HelpCircle,
  Mail,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../services/api';
import { copyToClipboard } from '../services/debug';
import { useAuthStore } from '../stores/useAuthStore';

export type InfoPageSlug =
  | 'about'
  | 'rules'
  | 'faq'
  | 'changelog'
  | 'privacy'
  | 'terms'
  | 'fair-play'
  | 'contact'
  | 'report';

interface InfoPageProps {
  slug: InfoPageSlug;
  onBack: () => void;
  onNavigate: (slug: InfoPageSlug) => void;
}

const NAV_TABS: Array<{ slug: InfoPageSlug; label: string }> = [
  { slug: 'about', label: 'About PathClash' },
  { slug: 'rules', label: 'Game Rules' },
  { slug: 'faq', label: 'FAQ' },
  { slug: 'changelog', label: 'Changelog' },
  { slug: 'privacy', label: 'Privacy Policy' },
  { slug: 'terms', label: 'Terms of Service' },
  { slug: 'fair-play', label: 'Fair Play' },
  { slug: 'contact', label: 'Contact' },
  { slug: 'report', label: 'Report & Features' },
];

export const InfoPage: React.FC<InfoPageProps> = ({ slug, onBack, onNavigate }) => {
  const { ensureSession } = useAuthStore();
  const [reportCategory, setReportCategory] = useState('other');
  const [reportTarget, setReportTarget] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitted, setReportSubmitted] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState<'email' | 'instagram' | null>(null);

  const handleCopyContact = async (value: string, field: 'email' | 'instagram') => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReportError(null);
    setReportSubmitted(null);
    if (reportDetails.trim().length < 10) {
      setReportError('Please provide at least 10 characters describing the issue.');
      return;
    }
    setSubmitting(true);
    try {
      const token = await ensureSession();
      if (token && reportTarget.trim()) {
        await api.reportPlayer(token, {
          username: reportTarget.trim(),
          category: reportCategory,
          details: reportDetails.trim(),
        });
      }
      setReportSubmitted('Your report has been logged for review. Thank you for helping keep PathClash fair and reliable.');
      setReportTarget('');
      setReportDetails('');
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Could not submit report right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text)] hover:bg-[var(--pc-elevated)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Lobby
        </button>

        <div className="flex flex-wrap gap-1.5">
          {NAV_TABS.map((t) => (
            <button
              key={t.slug}
              type="button"
              onClick={() => onNavigate(t.slug)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                slug === t.slug
                  ? 'bg-[#8B5CF6] text-white'
                  : 'border border-[var(--pc-border)] bg-[var(--pc-surface)] text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <article className="pc-panel rounded-xl p-6 sm:p-8">
        {slug === 'about' && (
          <div className="space-y-5">
            <header className="flex items-center gap-3 border-b border-[var(--pc-border)] pb-4">
              <Sparkles className="h-5 w-5 text-[#8B5CF6]" />
              <div>
                <h1 className="text-xl font-bold text-[var(--pc-text)]">About PathClash</h1>
                <p className="text-xs text-[var(--pc-text-muted)]">Every move matters. — Free browser-based barricade &amp; path-racing strategy</p>
              </div>
            </header>
            <div className="space-y-3 text-sm leading-relaxed text-[var(--pc-text-muted)]">
              <p>PathClash is a free online barricade strategy board game designed for instant, zero-friction play on desktop and mobile browsers. Race your pawn across a 9×9 grid while placing horizontal and vertical walls to lengthen your opponent&apos;s shortest route.</p>
              <p><strong className="text-[var(--pc-text)]">Built for Competitive Integrity:</strong> Every online match, wall placement, and game clock runs on a server-authoritative engine with exact parity between the TypeScript client and Python backend. No player can ever be completely walled off thanks to live breadth-first search validation.</p>
              <p><strong className="text-[var(--pc-text)]">Play Your Way:</strong> Jump into instant 1v1 Quick Play, climb the Elo-rated Ranked Arena, host private friend rooms or chaotic Four-Player Arena lobbies, sharpen tactics in daily puzzles, or train completely offline against five PathBot AI difficulty tiers.</p>
              <p><strong className="text-[var(--pc-text)]">100% Free &amp; Open Access:</strong> PathClash has no ads, no pay-to-win upgrades, and no mandatory downloads—play immediately as a guest or create a permanent email account to preserve your stats across devices.</p>
            </div>
          </div>
        )}

        {slug === 'rules' && (
          <div className="space-y-5">
            <header className="flex items-center gap-3 border-b border-[var(--pc-border)] pb-4">
              <BookOpen className="h-5 w-5 text-[#8B5CF6]" />
              <div>
                <h1 className="text-xl font-bold text-[var(--pc-text)]">Official PathClash Game Rules</h1>
                <p className="text-xs text-[var(--pc-text-muted)]">Authoritative rules enforced by both TypeScript and Python engines</p>
              </div>
            </header>
            <div className="space-y-3 text-sm leading-relaxed text-[var(--pc-text-muted)]">
              <p><strong className="text-[var(--pc-text)]">Objective:</strong> Be the first player to move your pawn to any square on your opposite goal edge. On a standard 9×9 board, South (Player 1) starts at e1 and races to row 9; North (Player 2) starts at e9 and races to row 1.</p>
              <p><strong className="text-[var(--pc-text)]">Turn Actions:</strong> On your turn, either move your pawn one orthogonal square (up, down, left, right) across an unblocked edge, or place one two-cell barricade from your inventory.</p>
              <p><strong className="text-[var(--pc-text)]">Jumping &amp; Diagonals:</strong> If an adjacent square is occupied by another pawn with no wall between you, you may jump directly over them to the square behind—unless blocked by a wall, board edge, or third pawn, in which case you may sidestep diagonally to any unblocked adjacent square next to that pawn.</p>
              <p><strong className="text-[var(--pc-text)]">Barricade Legality (BFS Path Guarantee):</strong> Barricades span exactly two cell edges, cannot overlap or cross existing barricades, and may never completely seal off any active player from reaching their goal edge. Every placement is validated with breadth-first search.</p>
              <p><strong className="text-[var(--pc-text)]">Four-Player Arena:</strong> Four players start at South, North, West, and East with 5 walls each by default. Turn order rotates clockwise. If a player resigns or times out, they are eliminated and their pawn is removed while the remaining players continue until one reaches their goal edge or stands last.</p>
            </div>
          </div>
        )}

        {slug === 'faq' && (
          <div className="space-y-5">
            <header className="flex items-center gap-3 border-b border-[var(--pc-border)] pb-4">
              <HelpCircle className="h-5 w-5 text-[#22D3EE]" />
              <h1 className="text-xl font-bold text-[var(--pc-text)]">Frequently Asked Questions</h1>
            </header>
            <div className="space-y-4 text-sm text-[var(--pc-text-muted)]">
              <div>
                <h2 className="font-semibold text-[var(--pc-text)]">Do I need an account to play?</h2>
                <p className="mt-1">No. Just set your display name from the sidebar or lobby and play immediately—online multiplayer, four-player rooms, puzzles, tournaments, and offline PathBot matches all work right away.</p>
              </div>
              <div>
                <h2 className="font-semibold text-[var(--pc-text)]">Can I play offline?</h2>
                <p className="mt-1">Yes. PathClash is a Progressive Web App. Matches against PathBot, local pass-and-play (2P and 4P), and the Strategy Sandbox run locally in your browser with automatic IndexedDB save recovery.</p>
              </div>
              <div>
                <h2 className="font-semibold text-[var(--pc-text)]">How are online moves verified?</h2>
                <p className="mt-1">Every online move, wall placement, clock tick, and match outcome is validated server-side by the authoritative Python game engine using versioned, transaction-safe updates.</p>
              </div>
              <div>
                <h2 className="font-semibold text-[var(--pc-text)]">Why are AI hints disabled during active competitive matches?</h2>
                <p className="mt-1">To preserve fair play, Replay Studio and AI tactical analysis only unlock after a match concludes.</p>
              </div>
            </div>
          </div>
        )}

        {slug === 'changelog' && (
          <div className="space-y-5">
            <header className="flex items-center gap-3 border-b border-[var(--pc-border)] pb-4">
              <Sparkles className="h-5 w-5 text-[#8B5CF6]" />
              <h1 className="text-xl font-bold text-[var(--pc-text)]">PathClash Changelog</h1>
            </header>
            <div className="space-y-4 text-sm text-[var(--pc-text-muted)]">
              <div>
                <h2 className="font-semibold text-[var(--pc-text)]">v2.0 — Competitive Platform &amp; Engine Upgrade</h2>
                <ul className="mt-1.5 list-disc space-y-1 pl-5">
                  <li>Evolved Midnight Navy design system, redesigned Lobby 2.0 hero and asymmetric mode discovery, collapsible desktop sidebar, mobile More drawer, and site footer.</li>
                  <li>Name-only player identity—no login friction or upgrade prompts.</li>
                  <li>Authoritative presence &amp; match lifecycle sweeper: accurate online/in-game counts, stale room &amp; abandoned match expiration, real-only Watch Live Matches.</li>
                  <li>PathBot AI Engine 2.0 with Zobrist hashing, transposition tables, iterative deepening, killer/history heuristics, and 4-player MaxN/paranoid search.</li>
                  <li>Replay Studio 2.0 (Web Worker analysis, eval chart, turning points), Puzzle Engine 2.0 (procedural generator + validation), and Strategy Sandbox 2.0 (position editor &amp; custom practice).</li>
                </ul>
              </div>
              <div>
                <h2 className="font-semibold text-[var(--pc-text)]">v1.5 — Precision Gameplay &amp; Touch Polish</h2>
                <ul className="mt-1.5 list-disc space-y-1 pl-5">
                  <li>Separated SVG cell and wall hitboxes eliminating stale barricade previews.</li>
                  <li>Unified Pointer Events with pawn drag-and-drop, draggable wall inventory, touch preview offset, and resign confirmation dialogs.</li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {slug === 'privacy' && (
          <div className="space-y-4 text-sm leading-relaxed text-[var(--pc-text-muted)]">
            <header className="flex items-center gap-3 border-b border-[var(--pc-border)] pb-4">
              <ShieldCheck className="h-5 w-5 text-[#22C55E]" />
              <h1 className="text-xl font-bold text-[var(--pc-text)]">Privacy Policy</h1>
            </header>
            <p>PathClash stores only the data required to run multiplayer matches, puzzle streaks, tournament brackets, and player display names. No third-party advertising trackers or behavioral ad networks are loaded.</p>
            <p>Session tokens, board preferences, and unfinished offline matches are stored locally in your browser via <code className="text-[var(--pc-text)]">localStorage</code> and IndexedDB. You may adjust profile visibility, online status visibility, and default replay privacy from your Profile settings at any time.</p>
          </div>
        )}

        {slug === 'terms' && (
          <div className="space-y-4 text-sm leading-relaxed text-[var(--pc-text-muted)]">
            <header className="flex items-center gap-3 border-b border-[var(--pc-border)] pb-4">
              <Scale className="h-5 w-5 text-[#8B5CF6]" />
              <h1 className="text-xl font-bold text-[var(--pc-text)]">Terms of Service</h1>
            </header>
            <p>PathClash is a free-to-play strategy gaming platform. Tournaments and matchmaking are strictly free-entry with no wagering, betting, or monetary prizes.</p>
            <p>Players agree to choose respectful display names, refrain from abusing automated scripts or rate limits, and respect match clocks and opponents. Accounts or sessions violating these rules may be restricted by platform moderators.</p>
          </div>
        )}

        {slug === 'fair-play' && (
          <div className="space-y-4 text-sm leading-relaxed text-[var(--pc-text-muted)]">
            <header className="flex items-center gap-3 border-b border-[var(--pc-border)] pb-4">
              <FileText className="h-5 w-5 text-[#22D3EE]" />
              <h1 className="text-xl font-bold text-[var(--pc-text)]">Fair Play Policy</h1>
            </header>
            <p>Competitive integrity is core to PathClash. External solver assistance during live online matches, intentional stalling, rating manipulation, and abusive conduct are prohibited.</p>
            <p>All online game logic and clocks run authoritatively on the server, and built-in AI analysis is automatically locked during active matches. Use the Report a Problem tool to flag suspected fair-play violations.</p>
          </div>
        )}

        {slug === 'contact' && (
          <div className="space-y-5 text-sm leading-relaxed text-[var(--pc-text-muted)]">
            <header className="flex items-center gap-3 border-b border-[var(--pc-border)] pb-4">
              <Mail className="h-5 w-5 text-[#8B5CF6]" />
              <div>
                <h1 className="text-xl font-bold text-[var(--pc-text)]">Contact &amp; New Feature Requests</h1>
                <p className="text-xs text-[var(--pc-text-muted)]">Reach the developer directly for bug reports, support, or feature ideas</p>
              </div>
            </header>

            <div className="grid gap-3 sm:grid-cols-2" data-testid="support-contact-cards">
              <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
                  Support &amp; Feature Request Email
                </div>
                <a
                  href="mailto:sumanofficial.dev@gmail.com"
                  data-testid="info-support-email"
                  className="mt-1.5 block break-all text-sm font-bold text-[#A78BFA] hover:underline"
                >
                  sumanofficial.dev@gmail.com
                </a>
                <button
                  type="button"
                  data-testid="copy-support-email-btn"
                  onClick={() => void handleCopyContact('sumanofficial.dev@gmail.com', 'email')}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text)] hover:border-[#8B5CF6]"
                >
                  {copiedField === 'email' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedField === 'email' ? 'Email Copied!' : 'Copy Email'}
                </button>
              </div>

              <div className="rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
                  Instagram (DM / Feature Ideas)
                </div>
                <a
                  href="https://instagram.com/__suman._.007"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="info-support-instagram"
                  className="mt-1.5 block text-sm font-bold text-[#22D3EE] hover:underline"
                >
                  @__suman._.007
                </a>
                <button
                  type="button"
                  data-testid="copy-support-instagram-btn"
                  onClick={() => void handleCopyContact('__suman._.007', 'instagram')}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pc-text)] hover:border-[#22D3EE]"
                >
                  {copiedField === 'instagram' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedField === 'instagram' ? 'Handle Copied!' : 'Copy Instagram'}
                </button>
              </div>
            </div>

            <p>Need to report a bug, fair-play concern, or suggest a new feature? Use the built-in <button type="button" onClick={() => onNavigate('report')} className="font-semibold text-[#8B5CF6] underline">Report a Problem &amp; Feature Requests</button> form or reach out directly via email or Instagram above.</p>
            <p>For gameplay rules and common questions, check the <button type="button" onClick={() => onNavigate('rules')} className="font-semibold text-[#22D3EE] underline">Game Rules</button> or <button type="button" onClick={() => onNavigate('faq')} className="font-semibold text-[#22D3EE] underline">FAQ</button>.</p>
          </div>
        )}

        {slug === 'report' && (
          <div className="space-y-5">
            <header className="flex items-center gap-3 border-b border-[var(--pc-border)] pb-4">
              <Flag className="h-5 w-5 text-red-400" />
              <div>
                <h1 className="text-xl font-bold text-[var(--pc-text)]">Report a Problem &amp; Feature Requests</h1>
                <p className="text-xs text-[var(--pc-text-muted)]">Report a bug, fair-play concern, or send a new feature request</p>
              </div>
            </header>

            <div className="grid gap-3 sm:grid-cols-2 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
                    Direct Email
                  </div>
                  <a
                    href="mailto:sumanofficial.dev@gmail.com"
                    className="block truncate font-bold text-[#A78BFA] hover:underline"
                  >
                    sumanofficial.dev@gmail.com
                  </a>
                </div>
                <button
                  type="button"
                  data-testid="report-copy-email-btn"
                  onClick={() => void handleCopyContact('sumanofficial.dev@gmail.com', 'email')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pc-text)]"
                >
                  {copiedField === 'email' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedField === 'email' ? 'Copied!' : 'Copy'}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--pc-text-muted)]">
                    Instagram
                  </div>
                  <a
                    href="https://instagram.com/__suman._.007"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate font-bold text-[#22D3EE] hover:underline"
                  >
                    @__suman._.007
                  </a>
                </div>
                <button
                  type="button"
                  data-testid="report-copy-instagram-btn"
                  onClick={() => void handleCopyContact('__suman._.007', 'instagram')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pc-text)]"
                >
                  {copiedField === 'instagram' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedField === 'instagram' ? 'Copied!' : 'Copy'}
                </button>
              </div>
            </div>

            <form onSubmit={handleReportSubmit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--pc-text-muted)]">
                    Category
                  </label>
                  <select
                    value={reportCategory}
                    onChange={(e) => setReportCategory(e.target.value)}
                    className="w-full rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm text-[var(--pc-text)]"
                  >
                    <option value="other">Bug / Technical Issue</option>
                    <option value="feature_request">New Feature Request</option>
                    <option value="cheating">Fair-Play / Suspected Engine Use</option>
                    <option value="stalling">Intentional Stalling</option>
                    <option value="harassment">Unsporting Behavior</option>
                    <option value="inappropriate_name">Inappropriate Display Name</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[var(--pc-text-muted)]">
                    Player Username (optional)
                  </label>
                  <input
                    type="text"
                    value={reportTarget}
                    onChange={(e) => setReportTarget(e.target.value)}
                    placeholder="Optional player username"
                    className="w-full rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm text-[var(--pc-text)]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[var(--pc-text-muted)]">
                  Details
                </label>
                <textarea
                  rows={4}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Describe what happened, or share your new feature idea…"
                  className="w-full rounded-lg border border-[var(--pc-border-strong)] bg-[var(--pc-bg)] px-3 py-2 text-sm text-[var(--pc-text)]"
                />
              </div>

              {reportError && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {reportError}
                </div>
              )}
              {reportSubmitted && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{reportSubmitted}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-[#8B5CF6] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#7C3AED] disabled:opacity-50"
              >
                {submitting ? 'Submitting…' : 'Submit Report / Request'}
              </button>
            </form>
          </div>
        )}
      </article>
    </div>
  );
};
