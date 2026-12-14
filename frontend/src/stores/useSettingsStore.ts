import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { BoardThemeId } from '../themes/boardThemes';
import { soundManager, type SoundPackId } from '../services/sound';

export type UIThemeMode = 'dark' | 'light';
export type PawnShapeId = 'orb' | 'diamond' | 'hexagon' | 'crown';
export type PawnColorPresetId = 'theme' | 'neon' | 'crimson_gold' | 'emerald_amber' | 'colorblind_safe';
export type WallDesignId = 'solid' | 'beveled' | 'laser' | 'minimal';
export type BoardTextureId = 'smooth' | 'grid' | 'carbon' | 'linen';
export type AnimationIntensity = 'full' | 'subtle' | 'off';

export const PAWN_COLOR_PRESETS: Record<
  PawnColorPresetId,
  { name: string; colors: [string, string, string, string] | null }
> = {
  theme: { name: 'Theme Default', colors: null },
  neon: { name: 'Cyber Neon', colors: ['#A855F7', '#06B6D4', '#FACC15', '#F43F5E'] },
  crimson_gold: { name: 'Imperial Gold', colors: ['#EF4444', '#F59E0B', '#38BDF8', '#10B981'] },
  emerald_amber: { name: 'Forest Clash', colors: ['#10B981', '#F59E0B', '#6366F1', '#EC4899'] },
  colorblind_safe: { name: 'Colorblind Safe (Okabe-Ito)', colors: ['#0072B2', '#E69F00', '#009E73', '#CC79A7'] },
};

export interface BoardVisualConfig {
  boardTheme: BoardThemeId;
  pawnShape: PawnShapeId;
  pawnColorPreset: PawnColorPresetId;
  wallDesign: WallDesignId;
  boardTexture: BoardTextureId;
  highContrast: boolean;
  animationIntensity: AnimationIntensity;
}

interface SettingsState extends BoardVisualConfig {
  uiTheme: UIThemeMode;
  soundEnabled: boolean;
  soundPack: SoundPackId;
  reducedMotion: boolean;
  autoRotateLocal: boolean;
  showShortestPath: boolean;
  muteReactions: boolean;
  setUITheme: (mode: UIThemeMode) => void;
  toggleUITheme: () => void;
  setBoardTheme: (id: BoardThemeId) => void;
  setPawnShape: (shape: PawnShapeId) => void;
  setPawnColorPreset: (preset: PawnColorPresetId) => void;
  setWallDesign: (design: WallDesignId) => void;
  setBoardTexture: (texture: BoardTextureId) => void;
  setSoundPack: (pack: SoundPackId) => void;
  setAnimationIntensity: (intensity: AnimationIntensity) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setReducedMotion: (enabled: boolean) => void;
  setHighContrast: (enabled: boolean) => void;
  setAutoRotateLocal: (enabled: boolean) => void;
  setShowShortestPath: (enabled: boolean) => void;
  setMuteReactions: (muted: boolean) => void;
  applyVisualConfig: (cfg: Partial<BoardVisualConfig> & { soundPack?: SoundPackId }) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      uiTheme: 'light',
      boardTheme: 'midnight',
      pawnShape: 'orb',
      pawnColorPreset: 'theme',
      wallDesign: 'solid',
      boardTexture: 'smooth',
      soundEnabled: true,
      soundPack: 'tactical',
      reducedMotion: false,
      animationIntensity: 'full',
      highContrast: false,
      autoRotateLocal: false,
      showShortestPath: false,
      muteReactions: false,

      setUITheme: (uiTheme) => set({ uiTheme }),
      toggleUITheme: () =>
        set((s) => ({ uiTheme: s.uiTheme === 'dark' ? 'light' : 'dark' })),
      setBoardTheme: (boardTheme) => set({ boardTheme }),
      setPawnShape: (pawnShape) => set({ pawnShape }),
      setPawnColorPreset: (pawnColorPreset) => set({ pawnColorPreset }),
      setWallDesign: (wallDesign) => set({ wallDesign }),
      setBoardTexture: (boardTexture) => set({ boardTexture }),
      setSoundPack: (soundPack) => {
        soundManager.setPack(soundPack);
        set({ soundPack });
      },
      setAnimationIntensity: (animationIntensity) =>
        set({ animationIntensity, reducedMotion: animationIntensity === 'off' }),
      setSoundEnabled: (soundEnabled) => {
        soundManager.setEnabled(soundEnabled);
        set({ soundEnabled });
      },
      setReducedMotion: (reducedMotion) =>
        set({ reducedMotion, animationIntensity: reducedMotion ? 'off' : 'full' }),
      setHighContrast: (highContrast) => set({ highContrast }),
      setAutoRotateLocal: (autoRotateLocal) => set({ autoRotateLocal }),
      setShowShortestPath: (showShortestPath) => set({ showShortestPath }),
      setMuteReactions: (muteReactions) => set({ muteReactions }),
      applyVisualConfig: (cfg) => {
        if (cfg.soundPack) soundManager.setPack(cfg.soundPack);
        set((s) => ({
          ...s,
          ...cfg,
          reducedMotion:
            cfg.animationIntensity !== undefined
              ? cfg.animationIntensity === 'off'
              : s.reducedMotion,
        }));
      },
    }),
    {
      name: 'pathclash-settings-v2',
      onRehydrateStorage: () => (state) => {
        if (state) {
          soundManager.setEnabled(state.soundEnabled);
          if (state.soundPack) soundManager.setPack(state.soundPack);
        }
      },
    }
  )
);
