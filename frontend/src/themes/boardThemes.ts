export type BoardThemeId =
  | 'midnight'
  | 'minimal'
  | 'arctic'
  | 'classic_wood'
  | 'cyber_grid'
  | 'premium_slate'
  | 'high_contrast'
  | 'forest'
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
    name: 'Midnight Classic',
    description: 'Signature PathClash deep navy with electric violet & tactical cyan.',
    boardBg: '#0B1220',
    boardBorder: '#26344D',
    cellBg: '#141E32',
    cellHover: '#1D2B45',
    goalP1Bg: 'rgba(139, 92, 246, 0.22)',
    goalP2Bg: 'rgba(34, 211, 238, 0.20)',
    wallColor: '#E2E8F0',
    wallStroke: '#94A3B8',
    wallPreviewValid: 'rgba(139, 92, 246, 0.88)',
    wallPreviewInvalid: 'rgba(239, 68, 68, 0.85)',
    p1Color: '#8B5CF6',
    p2Color: '#22D3EE',
    coordColor: '#64748B',
    legalDot: '#8B5CF6',
  },
  minimal: {
    id: 'minimal',
    name: 'Competitive Minimal',
    description: 'Distraction-free tournament contrast engineered for speed play.',
    boardBg: '#101218',
    boardBorder: '#2A2E3B',
    cellBg: '#1A1D26',
    cellHover: '#252A38',
    goalP1Bg: 'rgba(248, 250, 252, 0.14)',
    goalP2Bg: 'rgba(148, 163, 184, 0.18)',
    wallColor: '#F8FAFC',
    wallStroke: '#CBD5E1',
    wallPreviewValid: 'rgba(248, 250, 252, 0.82)',
    wallPreviewInvalid: 'rgba(239, 68, 68, 0.85)',
    p1Color: '#F8FAFC',
    p2Color: '#60A5FA',
    coordColor: '#71717A',
    legalDot: '#F8FAFC',
  },
  arctic: {
    id: 'arctic',
    name: 'Frosted Arctic',
    description: 'Crisp glacier slate with frosted cyan & indigo accents.',
    boardBg: '#DCE7F3',
    boardBorder: '#94A3B8',
    cellBg: '#F1F5F9',
    cellHover: '#E2E8F0',
    goalP1Bg: 'rgba(124, 58, 237, 0.16)',
    goalP2Bg: 'rgba(8, 145, 178, 0.18)',
    wallColor: '#1E293B',
    wallStroke: '#0F172A',
    wallPreviewValid: 'rgba(124, 58, 237, 0.82)',
    wallPreviewInvalid: 'rgba(220, 38, 38, 0.85)',
    p1Color: '#7C3AED',
    p2Color: '#0284C7',
    coordColor: '#475569',
    legalDot: '#7C3AED',
  },
  classic_wood: {
    id: 'classic_wood',
    name: 'Wooden Strategy',
    description: 'Warm walnut & maple tabletop aesthetics with tactile barricades.',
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
  cyber_grid: {
    id: 'cyber_grid',
    name: 'Cyber Arena',
    description: 'Obsidian esports grid with electric magenta & neon cyan.',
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
  premium_slate: {
    id: 'premium_slate',
    name: 'Premium Slate',
    description: 'Brushed titanium slate with champagne gold & ice-blue pieces.',
    boardBg: '#141923',
    boardBorder: '#334155',
    cellBg: '#1E2534',
    cellHover: '#293347',
    goalP1Bg: 'rgba(234, 179, 8, 0.20)',
    goalP2Bg: 'rgba(56, 189, 248, 0.20)',
    wallColor: '#CBD5E1',
    wallStroke: '#64748B',
    wallPreviewValid: 'rgba(234, 179, 8, 0.85)',
    wallPreviewInvalid: 'rgba(239, 68, 68, 0.85)',
    p1Color: '#EAB308',
    p2Color: '#38BDF8',
    coordColor: '#94A3B8',
    legalDot: '#EAB308',
  },
  high_contrast: {
    id: 'high_contrast',
    name: 'High Contrast',
    description: 'Maximum-legibility accessibility palette with bold outlines.',
    boardBg: '#02040A',
    boardBorder: '#F8FAFC',
    cellBg: '#0F172A',
    cellHover: '#1E293B',
    goalP1Bg: 'rgba(168, 85, 247, 0.36)',
    goalP2Bg: 'rgba(34, 211, 238, 0.34)',
    wallColor: '#FFFFFF',
    wallStroke: '#FACC15',
    wallPreviewValid: 'rgba(34, 197, 94, 0.95)',
    wallPreviewInvalid: 'rgba(239, 68, 68, 0.95)',
    p1Color: '#C084FC',
    p2Color: '#22D3EE',
    coordColor: '#F8FAFC',
    legalDot: '#22C55E',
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
