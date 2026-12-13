import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Award,
  BookOpen,
  Cpu,
  Home,
  Moon,
  Palette,
  Pencil,
  Puzzle,
  Settings,
  Shield,
  Sun,
  Swords,
  Trophy,
  UserPlus,
  UserRound,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { PlayerProfileDTO } from '../services/api';

export type MobileNavTarget =
  | 'lobby'
  | 'leaderboard'
  | 'puzzles'
  | 'tournaments'
  | 'profile'
  | 'match'
  | 'online_match'
  | 'tutorial'
  | 'studio'
  | 'settings'
  | 'admin';

interface MobileFloatingNavProps {
  activeView: string;
  hiddenForMatch: boolean;
  profile: PlayerProfileDTO | null;
  hasActiveOnlineMatch: boolean;
  isAdmin: boolean;
  uiTheme: 'dark' | 'light';
  reducedMotion: boolean;
  onNavigate: (target: MobileNavTarget) => void;
  onQuickPlay: () => void;
  onPlayComputer: () => void;
  onCreateFriendRoom: () => void;
  onCreate4PRoom: () => void;
  onOpenNameModal: () => void;
  onToggleTheme: () => void;
}

export const MobileFloatingNav: React.FC<MobileFloatingNavProps> = ({
  activeView,
  hiddenForMatch,
  profile,
  hasActiveOnlineMatch,
  isAdmin,
  uiTheme,
  reducedMotion,
  onNavigate,
  onQuickPlay,
  onPlayComputer,
  onCreateFriendRoom,
  onCreate4PRoom,
  onOpenNameModal,
  onToggleTheme,
}) => {
  const [scrollHidden, setScrollHidden] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [sheet, setSheet] = useState<'arena' | 'you' | null>(null);

  const lastYRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const revealTimerRef = useRef<number | null>(null);

  // Scroll-aware hide on downward scroll, immediate reveal on upward scroll, ~280ms reveal after stop
  useEffect(() => {
    if (hiddenForMatch) return;
    lastYRef.current = window.scrollY;

    const handleScroll = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const y = window.scrollY;
        const delta = y - lastYRef.current;
        lastYRef.current = y;

        if (revealTimerRef.current !== null) {
          window.clearTimeout(revealTimerRef.current);
          revealTimerRef.current = null;
        }

        if (y <= 24 || delta < -4) {
          setScrollHidden(false);
        } else if (delta > 4 && y > 36) {
          setScrollHidden(true);
          revealTimerRef.current = window.setTimeout(() => {
            setScrollHidden(false);
            revealTimerRef.current = null;
          }, 280);
        }
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (revealTimerRef.current !== null) window.clearTimeout(revealTimerRef.current);
    };
  }, [hiddenForMatch]);

  // Auto-hide when mobile on-screen keyboard is open
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return;
    const onResize = () => {
      const ratio = vv.height / window.innerHeight;
      setKeyboardOpen(ratio < 0.72);
    };
    vv.addEventListener('resize', onResize);
    return () => vv.removeEventListener('resize', onResize);
  }, []);

  if (hiddenForMatch) return null;

  const isNavHidden = (scrollHidden || keyboardOpen) && sheet === null;

  return (
    <>
      {/* Refined Translucent Floating Capsule */}
      <motion.nav
        aria-label="Mobile navigation"
        data-testid="mobile-floating-nav"
        data-hidden={isNavHidden ? 'true' : 'false'}
        initial={false}
        animate={{
          y: isNavHidden ? 110 : 0,
          opacity: isNavHidden ? 0 : 1,
        }}
        transition={
          reducedMotion
            ? { duration: 0.05 }
            : { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 }
        }
        style={{
          bottom: 'max(10px, env(safe-area-inset-bottom))',
          pointerEvents: isNavHidden ? 'none' : 'auto',
        }}
        className="fixed left-1/2 z-40 w-[min(calc(100vw-24px),400px)] -translate-x-1/2 lg:hidden"
      >
        <div className="grid grid-cols-5 items-center rounded-full border border-[var(--pc-border-strong)] bg-[var(--pc-surface)]/92 px-1.5 py-1.5 shadow-[0_12px_32px_rgba(2,6,23,0.45)] backdrop-blur-xl">
          {/* 1. Play */}
          <button
            type="button"
            data-testid="mobile-nav-play"
            onClick={() => {
              setSheet(null);
              onNavigate('lobby');
            }}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-semibold transition ${
              activeView === 'lobby' && sheet === null
                ? 'bg-[#8B5CF6]/12 text-[#A78BFA]'
                : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
            }`}
          >
            <Home className="h-[18px] w-[18px]" />
            <span>Play</span>
          </button>

          {/* 2. Rankings */}
          <button
            type="button"
            data-testid="mobile-nav-rankings"
            onClick={() => {
              setSheet(null);
              onNavigate('leaderboard');
            }}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-semibold transition ${
              activeView === 'leaderboard' && sheet === null
                ? 'bg-[#8B5CF6]/12 text-[#A78BFA]'
                : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
            }`}
          >
            <Trophy className="h-[18px] w-[18px]" />
            <span>Rankings</span>
          </button>

          {/* 3. Restrained Central Violet Arena Trigger */}
          <div className="flex items-center justify-center">
            <motion.button
              type="button"
              data-testid="mobile-nav-arena"
              aria-label="Open Arena quick actions"
              whileTap={reducedMotion ? undefined : { scale: 0.94 }}
              onClick={() => setSheet((s) => (s === 'arena' ? null : 'arena'))}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-[#8B5CF6] text-white shadow-md ring-2 ring-[#8B5CF6]/25 transition hover:bg-[#7C3AED]"
            >
              <Swords className="h-[19px] w-[19px]" />
            </motion.button>
          </div>

          {/* 4. Puzzles */}
          <button
            type="button"
            data-testid="mobile-nav-puzzles"
            onClick={() => {
              setSheet(null);
              onNavigate('puzzles');
            }}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-semibold transition ${
              activeView === 'puzzles' && sheet === null
                ? 'bg-[#8B5CF6]/12 text-[#A78BFA]'
                : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
            }`}
          >
            <Puzzle className="h-[18px] w-[18px]" />
            <span>Puzzles</span>
          </button>

          {/* 5. You Hub */}
          <button
            type="button"
            data-testid="mobile-nav-you"
            onClick={() => setSheet((s) => (s === 'you' ? null : 'you'))}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-full text-[10px] font-semibold transition ${
              sheet === 'you' || ['profile', 'studio', 'settings', 'tournaments', 'tutorial'].includes(activeView)
                ? 'bg-[#8B5CF6]/12 text-[#A78BFA]'
                : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
            }`}
          >
            {profile ? (
              <span
                className="flex h-[18px] w-[18px] items-center justify-center rounded-full text-[9px] font-extrabold text-white ring-1 ring-white/30"
                style={{ backgroundColor: profile.avatar_color }}
              >
                {profile.display_name.slice(0, 1).toUpperCase()}
              </span>
            ) : (
              <UserRound className="h-[18px] w-[18px]" />
            )}
            <span>You</span>
          </button>
        </div>
      </motion.nav>

      {/* Swipe-to-Dismiss Bottom Sheets (Arena Quick Actions & You Hub) */}
      <AnimatePresence>
        {sheet !== null && (
          <motion.div
            key="mobile-sheet-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0.05 : 0.18 }}
            onClick={() => setSheet(null)}
            className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-xs lg:hidden"
          >
            <motion.div
              key={`sheet-${sheet}`}
              data-testid={sheet === 'arena' ? 'mobile-arena-sheet' : 'mobile-you-sheet'}
              initial={reducedMotion ? false : { y: '100%' }}
              animate={{ y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { y: '100%' }}
              transition={
                reducedMotion
                  ? { duration: 0.05 }
                  : { type: 'spring', stiffness: 380, damping: 34 }
              }
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.45 }}
              onDragEnd={(_, info) => {
                if (info.offset.y > 70 || info.velocity.y > 400) {
                  setSheet(null);
                }
              }}
              onClick={(e) => e.stopPropagation()}
              className="pb-safe w-full rounded-t-3xl border-t border-[var(--pc-border-strong)] bg-[var(--pc-surface)] px-4 pt-3 pb-6 shadow-2xl"
            >
              {/* Drag handle pill */}
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--pc-border-strong)]" />

              {sheet === 'arena' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-extrabold text-[var(--pc-text)]">Arena Quick Launch</h3>
                      <p className="text-[11px] text-[var(--pc-text-muted)]">Jump straight into a match</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSheet(null)}
                      aria-label="Close Arena sheet"
                      className="rounded-lg p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        onQuickPlay();
                      }}
                      className="flex flex-col items-start gap-1.5 rounded-2xl border border-[#8B5CF6]/40 bg-[#8B5CF6]/14 p-3.5 text-left transition hover:bg-[#8B5CF6]/20"
                    >
                      <Zap className="h-5 w-5 text-[#A78BFA]" />
                      <div className="text-xs font-extrabold text-[var(--pc-text)]">Quick Play</div>
                      <div className="text-[10px] text-[var(--pc-text-muted)]">Online 1v1 · 5+3</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        onPlayComputer();
                      }}
                      className="flex flex-col items-start gap-1.5 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-3.5 text-left transition hover:border-[#22D3EE]/50"
                    >
                      <Cpu className="h-5 w-5 text-[#22D3EE]" />
                      <div className="text-xs font-extrabold text-[var(--pc-text)]">vs PathBot</div>
                      <div className="text-[10px] text-[var(--pc-text-muted)]">Offline AI · 5 tiers</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        onCreate4PRoom();
                      }}
                      className="flex flex-col items-start gap-1.5 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-3.5 text-left transition hover:border-[#FBBF24]/50"
                    >
                      <Users className="h-5 w-5 text-[#FBBF24]" />
                      <div className="text-xs font-extrabold text-[var(--pc-text)]">4-Player Arena</div>
                      <div className="text-[10px] text-[var(--pc-text-muted)]">Create 4P room</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        onCreateFriendRoom();
                      }}
                      className="flex flex-col items-start gap-1.5 rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] p-3.5 text-left transition hover:border-[#34D399]/50"
                    >
                      <UserPlus className="h-5 w-5 text-[#34D399]" />
                      <div className="text-xs font-extrabold text-[var(--pc-text)]">Play Friends</div>
                      <div className="text-[10px] text-[var(--pc-text-muted)]">Private invite code</div>
                    </button>
                  </div>

                  {hasActiveOnlineMatch && (
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        onNavigate('online_match');
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#34D399] py-2.5 text-xs font-extrabold text-slate-950"
                    >
                      <Swords className="h-4 w-4" /> Return to Active Online Match
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => {
                        setSheet(null);
                        onOpenNameModal();
                      }}
                      className="flex items-center gap-2.5 text-left"
                    >
                      <span
                        className="flex h-10 w-10 items-center justify-center rounded-full text-sm font-extrabold text-white"
                        style={{ backgroundColor: profile?.avatar_color ?? '#8B5CF6' }}
                      >
                        {(profile?.display_name || 'P').slice(0, 1).toUpperCase()}
                      </span>
                      <div>
                        <div className="flex items-center gap-1.5 text-sm font-extrabold text-[var(--pc-text)]">
                          <span>{profile?.display_name ?? 'Set Player Name'}</span>
                          <Pencil className="h-3.5 w-3.5 text-[var(--pc-text-muted)]" />
                        </div>
                        <div className="font-mono-num text-[11px] text-[var(--pc-text-muted)]">
                          {profile ? `Rating ${profile.elo_rating} · Tap to manage` : 'Guest or permanent account'}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSheet(null)}
                      aria-label="Close You hub"
                      className="rounded-lg p-1.5 text-[var(--pc-text-muted)] hover:bg-[var(--pc-elevated)] hover:text-[var(--pc-text)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { label: 'Profile', icon: <UserRound className="h-4 w-4" />, target: 'profile' as MobileNavTarget },
                      { label: 'Tournaments', icon: <Award className="h-4 w-4" />, target: 'tournaments' as MobileNavTarget },
                      { label: 'Board Studio', icon: <Palette className="h-4 w-4" />, target: 'studio' as MobileNavTarget },
                      { label: 'Settings', icon: <Settings className="h-4 w-4" />, target: 'settings' as MobileNavTarget },
                      { label: 'How to Play', icon: <BookOpen className="h-4 w-4" />, target: 'tutorial' as MobileNavTarget },
                      ...(isAdmin
                        ? [{ label: 'Super Admin', icon: <Shield className="h-4 w-4" />, target: 'admin' as MobileNavTarget }]
                        : []),
                    ].map((entry) => (
                      <button
                        key={entry.label}
                        type="button"
                        onClick={() => {
                          setSheet(null);
                          onNavigate(entry.target);
                        }}
                        className="flex items-center gap-2.5 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-elevated)] px-3 py-2.5 text-xs font-semibold text-[var(--pc-text)]"
                      >
                        <span className="text-[#8B5CF6]">{entry.icon}</span>
                        <span>{entry.label}</span>
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="flex w-full items-center justify-between rounded-xl border border-[var(--pc-border)] bg-[var(--pc-bg)]/60 px-3.5 py-2.5 text-xs font-semibold text-[var(--pc-text)]"
                  >
                    <span>Appearance: {uiTheme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
                    {uiTheme === 'dark' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
