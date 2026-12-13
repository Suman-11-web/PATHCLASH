import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  Moon,
  Palette,
  RotateCcw,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BOARD_THEME_LIST, type BoardThemeId } from '../themes/boardThemes';
import {
  PAWN_COLOR_PRESETS,
  useSettingsStore,
  type AnimationIntensity,
  type BoardTextureId,
  type BoardVisualConfig,
  type PawnColorPresetId,
  type PawnShapeId,
  type WallDesignId,
} from '../stores/useSettingsStore';
import { soundManager, type SoundPackId } from '../services/sound';
import { usePwaStore } from '../stores/usePwaStore';
import { createInitialState } from '../game-engine';
import { GameBoard } from '../components/GameBoard';
import { StrategySandbox } from '../components/StrategySandbox';

const PAWN_SHAPES: { id: PawnShapeId; label: string }[] = [
  { id: 'orb', label: 'Classic Orb' },
  { id: 'diamond', label: 'Tactical Diamond' },
  { id: 'hexagon', label: 'Hex Core' },
  { id: 'crown', label: 'Royal Crown' },
];

const WALL_DESIGNS: { id: WallDesignId; label: string }[] = [
  { id: 'solid', label: 'Solid Barricade' },
  { id: 'beveled', label: 'Beveled Edge' },
  { id: 'laser', label: 'Neon Laser' },
  { id: 'minimal', label: 'Slim Minimal' },
];

const BOARD_TEXTURES: { id: BoardTextureId; label: string }[] = [
  { id: 'smooth', label: 'Smooth Matte' },
  { id: 'grid', label: 'Tactical Grid' },
  { id: 'carbon', label: 'Carbon Weave' },
  { id: 'linen', label: 'Fine Linen' },
];

const SOUND_PACKS: { id: SoundPackId; label: string }[] = [
  { id: 'tactical', label: 'Tactical Crisp' },
  { id: 'wood', label: 'Warm Wood' },
  { id: 'synth', label: 'Arcade Synth' },
  { id: 'minimal', label: 'Soft Minimal' },
];

const ANIMATION_LEVELS: { id: AnimationIntensity; label: string }[] = [
  { id: 'full', label: 'Full Spring' },
  { id: 'subtle', label: 'Subtle' },
  { id: 'off', label: 'Reduced / Off' },
];

interface SettingsPageProps {
  initialSection?: 'studio' | 'preferences' | 'sandbox';
  onLaunchCustomMatch?: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  initialSection = 'studio',
  onLaunchCustomMatch,
}) => {
  const settings = useSettingsStore();
  const { canInstall, isInstalled, promptInstall } = usePwaStore();
  const [activeTab, setActiveTab] = useState<'studio' | 'sandbox'>(
    initialSection === 'sandbox' ? 'sandbox' : 'studio'
  );

  const [draft, setDraft] = useState<BoardVisualConfig & { soundPack: SoundPackId }>({
    boardTheme: settings.boardTheme,
    pawnShape: settings.pawnShape,
    pawnColorPreset: settings.pawnColorPreset,
    wallDesign: settings.wallDesign,
    boardTexture: settings.boardTexture,
    highContrast: settings.highContrast,
    animationIntensity: settings.animationIntensity,
    soundPack: settings.soundPack,
  });
  const [preview4P, setPreview4P] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const previewGame = useMemo(() => {
    const base = createInitialState({
      boardSize: 7,
      playerCount: preview4P ? 4 : 2,
      wallsPerPlayer: preview4P ? 5 : 8,
    });
    return {
      ...base,
      walls: [
        { row: 2, col: 2, orientation: 'H' as const, placedBy: 0 },
        { row: 3, col: 4, orientation: 'V' as const, placedBy: 1 },
      ],
    };
  }, [preview4P]);

  const hasChanges =
    draft.boardTheme !== settings.boardTheme ||
    draft.pawnShape !== settings.pawnShape ||
    draft.pawnColorPreset !== settings.pawnColorPreset ||
    draft.wallDesign !== settings.wallDesign ||
    draft.boardTexture !== settings.boardTexture ||
    draft.highContrast !== settings.highContrast ||
    draft.animationIntensity !== settings.animationIntensity ||
    draft.soundPack !== settings.soundPack;

  const handleApply = () => {
    settings.applyVisualConfig(draft);
    soundManager.play('pawn');
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleReset = () => {
    const defaults: BoardVisualConfig & { soundPack: SoundPackId } = {
      boardTheme: 'midnight',
      pawnShape: 'orb',
      pawnColorPreset: 'theme',
      wallDesign: 'solid',
      boardTexture: 'smooth',
      highContrast: false,
      animationIntensity: 'full',
      soundPack: 'tactical',
    };
    setDraft(defaults);
    settings.applyVisualConfig(defaults);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 overflow-x-clip px-3.5 py-5 pb-floating-nav sm:px-6 lg:pb-10">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="w-full min-w-0 lg:flex-1">
          <h1 className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight text-[var(--pc-text)] sm:text-2xl">
            <Palette className="h-6 w-6 shrink-0 text-[#8B5CF6]" />
            <span>Board Studio &amp; Strategy Sandbox</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--pc-text-muted)]">
            Customize themes, pawns, walls, and audio — or build custom 2P/4P tactical boards in the Strategy Sandbox.
          </p>
          <div className="mt-3 grid w-full grid-cols-2 gap-1 rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-1 sm:inline-flex sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('studio')}
              className={`rounded-lg px-2.5 py-2 text-center text-xs font-bold leading-tight transition sm:px-3.5 sm:py-1.5 ${
                activeTab === 'studio'
                  ? 'bg-[#8B5CF6] text-white'
                  : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
              }`}
            >
              Board Studio &amp; Preferences
            </button>
            <button
              type="button"
              data-testid="sandbox-tab-btn"
              onClick={() => setActiveTab('sandbox')}
              className={`rounded-lg px-2.5 py-2 text-center text-xs font-bold leading-tight transition sm:px-3.5 sm:py-1.5 ${
                activeTab === 'sandbox'
                  ? 'bg-[#22D3EE] text-slate-950'
                  : 'text-[var(--pc-text-muted)] hover:text-[var(--pc-text)]'
              }`}
            >
              Strategy Sandbox
            </button>
          </div>
        </div>

        <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
          <button
            onClick={handleReset}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--pc-border)] px-3.5 py-2 text-xs font-semibold text-[var(--pc-muted)] hover:text-[var(--pc-text)] sm:flex-initial"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            Reset Defaults
          </button>
          <button
            onClick={handleApply}
            data-testid="apply-studio-btn"
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white transition sm:flex-initial ${
              hasChanges
                ? 'bg-[#8B5CF6] hover:bg-[#7C3AED] shadow-lg shadow-[#8B5CF6]/25'
                : 'bg-emerald-600/80'
            }`}
          >
            <Check className="h-4 w-4 shrink-0" />
            {savedNotice ? 'Applied!' : hasChanges ? 'Apply Changes' : 'Saved'}
          </button>
        </div>
      </div>

      {activeTab === 'sandbox' ? (
        <StrategySandbox onLaunchMatch={() => onLaunchCustomMatch?.()} />
      ) : (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        {/* Left: Controls */}
        <div className="min-w-0 space-y-5">
          {/* 7 Original Themes */}
          <section className="min-w-0 overflow-hidden rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4 sm:p-5">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wider text-[var(--pc-muted)]">
              Board Theme (7 Originals)
            </h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {BOARD_THEME_LIST.map((theme) => {
                const active = draft.boardTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, boardTheme: theme.id as BoardThemeId }))}
                    className={`flex w-full min-w-0 items-center gap-3 overflow-hidden rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-[#8B5CF6] bg-[#8B5CF6]/10'
                        : 'border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] hover:border-[#8B5CF6]/40'
                    }`}
                  >
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center gap-1 rounded-lg border"
                      style={{ backgroundColor: theme.boardBg, borderColor: theme.boardBorder }}
                    >
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: theme.p1Color }} />
                      <span className="h-3 w-3 rounded-full" style={{ backgroundColor: theme.p2Color }} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-[var(--pc-text)]">{theme.name}</div>
                      <div className="line-clamp-2 text-[11px] leading-snug text-[var(--pc-muted)]">{theme.description}</div>
                    </div>
                    {active && <Check className="h-4 w-4 shrink-0 text-[#8B5CF6]" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Pawn Shapes & Colors */}
          <section className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--pc-muted)] mb-2.5">
                Pawn Shape
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PAWN_SHAPES.map((shape) => (
                  <button
                    key={shape.id}
                    onClick={() => setDraft((d) => ({ ...d, pawnShape: shape.id }))}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      draft.pawnShape === shape.id
                        ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[var(--pc-text)]'
                        : 'border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] text-[var(--pc-muted)]'
                    }`}
                  >
                    {shape.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--pc-muted)] mb-2.5">
                Pawn Color Palette
              </h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(PAWN_COLOR_PRESETS) as PawnColorPresetId[]).map((presetId) => {
                  const preset = PAWN_COLOR_PRESETS[presetId];
                  const active = draft.pawnColorPreset === presetId;
                  return (
                    <button
                      key={presetId}
                      onClick={() => setDraft((d) => ({ ...d, pawnColorPreset: presetId }))}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                        active
                          ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[var(--pc-text)]'
                          : 'border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] text-[var(--pc-muted)]'
                      }`}
                    >
                      <span>{preset.name}</span>
                      {preset.colors && (
                        <span className="flex items-center gap-1">
                          {preset.colors.map((c) => (
                            <span key={c} className="h-3 w-3 rounded-full" style={{ backgroundColor: c }} />
                          ))}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Wall Designs & Board Textures */}
          <section className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--pc-muted)] mb-2.5">
                Wall Design
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {WALL_DESIGNS.map((wd) => (
                  <button
                    key={wd.id}
                    onClick={() => setDraft((d) => ({ ...d, wallDesign: wd.id }))}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      draft.wallDesign === wd.id
                        ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[var(--pc-text)]'
                        : 'border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] text-[var(--pc-muted)]'
                    }`}
                  >
                    {wd.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--pc-muted)] mb-2.5">
                Board Surface Texture
              </h2>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {BOARD_TEXTURES.map((tex) => (
                  <button
                    key={tex.id}
                    onClick={() => setDraft((d) => ({ ...d, boardTexture: tex.id }))}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      draft.boardTexture === tex.id
                        ? 'border-[#22D3EE] bg-[#22D3EE]/15 text-[var(--pc-text)]'
                        : 'border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] text-[var(--pc-muted)]'
                    }`}
                  >
                    {tex.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Audio, Animation & Accessibility */}
          <section className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5 space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--pc-muted)]">
              Audio, Motion & Accessibility
            </h2>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SOUND_PACKS.map((sp) => (
                <button
                  key={sp.id}
                  onClick={() => {
                    setDraft((d) => ({ ...d, soundPack: sp.id }));
                    soundManager.setPack(sp.id);
                    soundManager.play('wall');
                  }}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    draft.soundPack === sp.id
                      ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[var(--pc-text)]'
                      : 'border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] text-[var(--pc-muted)]'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {ANIMATION_LEVELS.map((al) => (
                <button
                  key={al.id}
                  onClick={() => setDraft((d) => ({ ...d, animationIntensity: al.id }))}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    draft.animationIntensity === al.id
                      ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-[var(--pc-text)]'
                      : 'border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] text-[var(--pc-muted)]'
                  }`}
                >
                  {al.label}
                </button>
              ))}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <button
                onClick={() => settings.toggleUITheme()}
                className="flex items-center justify-between rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] px-3.5 py-2.5 text-xs font-semibold text-[var(--pc-text)]"
              >
                <span className="flex items-center gap-2">
                  {settings.uiTheme === 'dark' ? <Moon className="h-4 w-4 text-[#8B5CF6]" /> : <Sun className="h-4 w-4 text-amber-400" />}
                  Interface Mode
                </span>
                <span className="text-[var(--pc-muted)] capitalize">{settings.uiTheme}</span>
              </button>

              <button
                onClick={() => settings.setSoundEnabled(!settings.soundEnabled)}
                className="flex items-center justify-between rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] px-3.5 py-2.5 text-xs font-semibold text-[var(--pc-text)]"
              >
                <span className="flex items-center gap-2">
                  {settings.soundEnabled ? <Volume2 className="h-4 w-4 text-emerald-400" /> : <VolumeX className="h-4 w-4 text-rose-400" />}
                  Sound Effects
                </span>
                <span className="text-[var(--pc-muted)]">{settings.soundEnabled ? 'On' : 'Muted'}</span>
              </button>

              <button
                onClick={() => setDraft((d) => ({ ...d, highContrast: !d.highContrast }))}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                  draft.highContrast
                    ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300'
                    : 'border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] text-[var(--pc-text)]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Eye className="h-4 w-4" />
                  High-Contrast Mode
                </span>
                <span>{draft.highContrast ? 'Enabled' : 'Off'}</span>
              </button>

              <button
                onClick={() => settings.setAutoRotateLocal(!settings.autoRotateLocal)}
                className="flex items-center justify-between rounded-xl border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] px-3.5 py-2.5 text-xs font-semibold text-[var(--pc-text)]"
              >
                <span className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#22D3EE]" />
                  Auto-Rotate Local Board
                </span>
                <span className="text-[var(--pc-muted)]">{settings.autoRotateLocal ? 'On' : 'Off'}</span>
              </button>
            </div>
          </section>
        </div>

        {/* Right: Sticky Live Board Preview & PWA Install Card */}
        <div className="min-w-0 space-y-5">
          <div className="space-y-5 lg:sticky lg:top-6">
            <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[var(--pc-text)]">Live Board Preview</h2>
                  <p className="text-[11px] text-[var(--pc-muted)]">
                    Inspect changes before clicking Apply
                  </p>
                </div>
                <div className="flex shrink-0 rounded-lg border border-[var(--pc-border)] bg-[var(--pc-surface-elevated)] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setPreview4P(false)}
                    className={`rounded-md px-2.5 py-1 ${!preview4P ? 'bg-[#8B5CF6] text-white' : 'text-[var(--pc-muted)]'}`}
                  >
                    2P
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreview4P(true)}
                    className={`rounded-md px-2.5 py-1 ${preview4P ? 'bg-[#8B5CF6] text-white' : 'text-[var(--pc-muted)]'}`}
                  >
                    4P
                  </button>
                </div>
              </div>

              <div className="mx-auto w-full max-w-[380px]">
                <GameBoard
                  game={previewGame}
                  inputMode="pawn"
                  pendingWall={null}
                  onMove={() => undefined}
                  onSelectPendingWall={() => undefined}
                  disabled
                  previewOverride={draft}
                />
              </div>
            </div>

            {/* PWA Install Guidance Card */}
            <div className="rounded-2xl border border-[var(--pc-border)] bg-[var(--pc-surface)] p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[var(--pc-text)] flex items-center gap-2">
                  <Download className="h-4 w-4 text-[#22D3EE]" />
                  Install PathClash App (PWA)
                </h3>
                {isInstalled && (
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
                    Installed
                  </span>
                )}
              </div>
              <p className="text-xs leading-relaxed text-[var(--pc-muted)]">
                Install PathClash on Android, desktop Chrome/Edge, or iOS Safari (<span className="text-[var(--pc-text)]">Share → Add to Home Screen</span>) for instant launch, offline vs-Computer AI, 2P/4P local play, and cached tactical puzzles.
              </p>
              {canInstall && (
                <button
                  onClick={() => void promptInstall()}
                  className="mt-1 flex w-full items-center justify-center gap-2 rounded-xl bg-[#22D3EE] px-4 py-2.5 text-xs font-bold text-[#090D19] hover:bg-[#06B6D4]"
                >
                  <Download className="h-4 w-4" />
                  Install PathClash Now
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
