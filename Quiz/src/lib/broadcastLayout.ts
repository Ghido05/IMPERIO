/**
 * Coordinate pixel esatte per il Broadcast OBS 1920×1080 (Layout B — L-Frame).
 *
 * Matematica 16:9 esatta (zero tagli, zero distorsioni):
 * - Canvas totale:        1920 × 1080
 * - Presentazione (sotto-sx): 1504 × 846  (94×16 × 94×9  = 16:9 esatto)
 * - GoPro (alto-dx):           416 × 234  (26×16 × 26×9  = 16:9 esatto)
 * - Barra Punteggi (alto-sx): 1504 × 234  (1504 + 416 = 1920)
 * - Colonna Info (sotto-dx):   416 × 846  (234 + 846  = 1080)
 */

export interface BroadcastRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export const BROADCAST_CANVAS = {
  width: 1920,
  height: 1080,
} as const;

export const LAYOUT_B_RECTS = {
  scoreBar: { x: 0, y: 0, w: 1504, h: 234 } as BroadcastRect,
  gopro: { x: 1504, y: 0, w: 416, h: 234 } as BroadcastRect,
  presentation: { x: 0, y: 234, w: 1504, h: 846 } as BroadcastRect,
  sidebar: { x: 1504, y: 234, w: 416, h: 846 } as BroadcastRect,
} as const;

export const CAM_SCENE_RECTS = {
  scoreBar: { x: 0, y: 0, w: 1920, h: 168 } as BroadcastRect,
  goproFull: { x: 0, y: 0, w: 1920, h: 1080 } as BroadcastRect,
} as const;

export const SCOREBOARD_BAR_BG_PATH = '/Icone/sfondi/sfondo_barra_punteggi.jpg';

export const BROADCAST_BONUS_META = [
  { key: 'dado', label: 'Dado', shortLabel: 'DADO', emoji: '🎲' },
  { key: 'switch', label: 'Switch', shortLabel: 'SWITCH', emoji: '🔄' },
  { key: 'arco', label: 'Arco', shortLabel: 'ARCO', emoji: '🏹' },
  { key: 'scudo', label: 'Scudo', shortLabel: 'SCUDO', emoji: '🛡️' },
] as const;

export interface BroadcastFeedEvent {
  id: string;
  teamIndex: number;
  teamName: string;
  kind: 'score_up' | 'score_down' | 'bonus_gain' | 'bonus_use';
  label: string;
  timestamp: number;
}

export interface BroadcastTeamVisual {
  index: number;
  name: string;
  barBg: string;
  accentHex: string;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
  glowBg: string;
  activeBorder: string;
  rankDot: string;
}

export function getBroadcastTeamVisuals(teamNames: string[]): BroadcastTeamVisual[] {
  return [
    {
      index: 0,
      name: teamNames[0] || 'SQUADRA 1',
      barBg: 'bg-red-600',
      accentHex: '#ef4444',
      badgeBg: 'bg-red-600/20',
      badgeBorder: 'border-red-500/50',
      badgeText: 'text-red-300',
      glowBg: 'from-red-600/35 via-amber-500/15 to-transparent',
      activeBorder: 'border-red-400/90 shadow-[0_0_28px_rgba(239,68,68,0.45)]',
      rankDot: 'bg-red-500',
    },
    {
      index: 1,
      name: teamNames[1] || 'SQUADRA 2',
      barBg: 'bg-blue-600',
      accentHex: '#3b82f6',
      badgeBg: 'bg-blue-600/20',
      badgeBorder: 'border-blue-400/50',
      badgeText: 'text-blue-300',
      glowBg: 'from-blue-600/35 via-cyan-400/15 to-transparent',
      activeBorder: 'border-cyan-300/90 shadow-[0_0_28px_rgba(59,130,246,0.45)]',
      rankDot: 'bg-blue-500',
    },
    {
      index: 2,
      name: teamNames[2] || 'SQUADRA 3',
      barBg: 'bg-emerald-600',
      accentHex: '#10b981',
      badgeBg: 'bg-emerald-600/20',
      badgeBorder: 'border-emerald-400/50',
      badgeText: 'text-emerald-300',
      glowBg: 'from-emerald-600/35 via-amber-300/15 to-transparent',
      activeBorder: 'border-emerald-300/90 shadow-[0_0_28px_rgba(16,185,129,0.45)]',
      rankDot: 'bg-emerald-500',
    },
  ];
}
