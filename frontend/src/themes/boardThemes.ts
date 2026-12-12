export type BoardThemeId =
  | 'midnight'
  | 'arctic'
  | 'cyber_grid'
  | 'forest'
  | 'minimal'
  | 'classic_wood'
  | 'neon_arena';

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  description: string;
  boardBg: string;
  boardBorder: string;
  cellBg: string;
  cellHover: string;
  goalP1Bg: string;
  goalP2Bg: string;
  wallColor: string;
  wallStroke: string;
  wallPreviewValid: string;
  wallPreviewInvalid: string;
  p1Color: string;
  p2Color: string;
  coordColor: string;
  legalDot: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    description: 'Signature PathClash deep navy with violet & cyan accents.',
    boardBg: '#0E1526',
    boardBorder: '#24314A',
    cellBg: '#182238',
    cellHover: '#22304D',
    goalP1Bg: 'rgba(139, 92, 246, 0.22)',
    goalP2Bg: 'rgba(34, 211, 238, 0.20)',
    wallColor: '#E2E8F0',
    wallStroke: '#94A3B8',
    wallPreviewValid: 'rgba(139, 92, 246, 0.85)',
    wallPreviewInvalid: 'rgba(239, 68, 68, 0.85)',
    p1Color: '#8B5CF6',
    p2Color: '#22D3EE',
    coordColor: '#64748B',
    legalDot: '#8B5CF6',
  },
  arctic: {
    id: 'arctic',
    name: 'Arctic',
    description: 'Crisp glacier slate with frosted cyan highlights.',
    boardBg: '#DCE7F3',
    boardBorder: '#94A3B8',
    cellBg: '#F1F5F9',
    cellHover: '#E2E8F0',
    goalP1Bg: 'rgba(124, 58, 237, 0.16)',
    goalP2Bg: 'rgba(8, 145, 178, 0.18)',
    wallColor: '#1E293B',
    wallStroke: '#0F172A',
    wallPreviewValid: 'rgba(124, 58, 237, 0.8)',
    wallPreviewInvalid: 'rgba(220, 38, 38, 0.85)',
    p1Color: '#7C3AED',
    p2Color: '#0284C7',
    coordColor: '#475569',
    legalDot: '#7C3AED',
  },
  cyber_grid: {
    id: 'cyber_grid',
    name: 'Cyber Grid',
    description: 'High-tech obsidian grid with electric magenta & cyan.',
    boardBg: '#070B14',
    boardBorder: '#1E293B',
    cellBg: '#101829',
    cellHover: '#1A2742',
    goalP1Bg: 'rgba(217, 70, 239, 0.20)',
    goalP2Bg: 'rgba(34, 211, 238, 0.20)',
    wallColor: '#38BDF8',
    wallStroke: '#0284C7',
    wallPreviewValid: 'rgba(34, 211, 238, 0.9)',
    wallPreviewInvalid: 'rgba(244, 63, 94, 0.9)',
    p1Color: '#E879F9',
    p2Color: '#22D3EE',
    coordColor: '#475569',
    legalDot: '#22D3EE',
  },
  forest: {
    id: 'forest',
    name: 'Forest',
    description: 'Calm moss and emerald board for long tactical sessions.',
    boardBg: '#0D1C16',
    boardBorder: '#1E3A2F',
    cellBg: '#162B22',
    cellHover: '#1F3D30',
    goalP1Bg: 'rgba(34, 197, 94, 0.22)',
    goalP2Bg: 'rgba(250, 204, 21, 0.18)',
    wallColor: '#D6D3D1',
    wallStroke: '#A8A29E',
    wallPreviewValid: 'rgba(34, 197, 94, 0.85)',
    wallPreviewInvalid: 'rgba(239, 68, 68, 0.85)',
    p1Color: '#22C55E',
    p2Color: '#FACC15',
    coordColor: '#6EE7B7',
    legalDot: '#22C55E',
  },
  minimal: {
    id: 'minimal',
    name: 'Minimal',
    description: 'Distraction-free monochrome contrast.',
    boardBg: '#121216',
    boardBorder: '#2C2C35',
    cellBg: '#1E1E24',
    cellHover: '#2B2B35',
    goalP1Bg: 'rgba(248, 250, 252, 0.14)',
    goalP2Bg: 'rgba(148, 163, 184, 0.18)',
    wallColor: '#F8FAFC',
    wallStroke: '#CBD5E1',
    wallPreviewValid: 'rgba(248, 250, 252, 0.78)',
    wallPreviewInvalid: 'rgba(239, 68, 68, 0.85)',
    p1Color: '#F8FAFC',
    p2Color: '#60A5FA',
    coordColor: '#71717A',
    legalDot: '#F8FAFC',
  },
  classic_wood: {
    id: 'classic_wood',
    name: 'Classic Wood',
    description: 'Warm walnut & maple tabletop aesthetics.',
    boardBg: '#2B1D14',
    boardBorder: '#4A3325',
    cellBg: '#3D2A1E',
    cellHover: '#4F3727',
    goalP1Bg: 'rgba(245, 158, 11, 0.22)',
    goalP2Bg: 'rgba(56, 189, 248, 0.20)',
    wallColor: '#F3D7B3',
    wallStroke: '#C69C6D',
    wallPreviewValid: 'rgba(245, 158, 11, 0.85)',
    wallPreviewInvalid: 'rgba(239, 68, 68, 0.85)',
    p1Color: '#F59E0B',
    p2Color: '#38BDF8',
    coordColor: '#A88972',
    legalDot: '#F59E0B',
  },
  neon_arena: {
    id: 'neon_arena',
    name: 'Neon Arena',
    description: 'Tournament stage lighting with crisp high-contrast edges.',
    boardBg: '#090D19',
    boardBorder: '#8B5CF6',
    cellBg: '#131B2E',
    cellHover: '#1D2944',
    goalP1Bg: 'rgba(139, 92, 246, 0.28)',
    goalP2Bg: 'rgba(34, 211, 238, 0.26)',
    wallColor: '#F8FAFC',
    wallStroke: '#8B5CF6',
    wallPreviewValid: 'rgba(34, 197, 94, 0.9)',
    wallPreviewInvalid: 'rgba(239, 68, 68, 0.9)',
    p1Color: '#A78BFA',
    p2Color: '#22D3EE',
    coordColor: '#818CF8',
    legalDot: '#22C55E',
  },
};

export const BOARD_THEME_LIST: BoardTheme[] = Object.values(BOARD_THEMES);
