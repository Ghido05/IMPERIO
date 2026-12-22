import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useGameData } from './context/GameDataContext';
import { useScores } from './context/ScoreContext';
import { useSyncedState } from './hooks/useSyncedState';
import { assetUrl, findKnownPublicAsset } from './lib/assetUrl';
import { sendSerialReset } from './lib/webSerial';
import { playTeamBookingSound } from './lib/teamBookingSound';

export type TeamId = 1 | 2 | 3;

export type DiceFaceKey =
  | 'zero'    // 1 faccia con numero 0
  | 'right_1' // Faccia 1 freccia destra
  | 'right_2' // Faccia 1 freccia destra (seconda faccia)
  | 'left_1'  // Faccia 1 freccia sinistra
  | 'left_2'  // Faccia 1 freccia sinistra (seconda faccia)
  | 'double'; // 1 faccia con numero 2 e due frecce (una a dx e una a sx, una sopra l'altra)

export type DiceFaceType = 'zero' | 'right' | 'left' | 'double';

export interface DiceFaceMeta {
  key: DiceFaceKey;
  type: DiceFaceType;
  value: number;
  direction?: 'right' | 'left' | 'both';
  labelShort: string;
}

export interface DiceRollState {
  rollId: number;
  face: DiceFaceKey;
  startedAt: number;
}

export const DICE_FACES_CONFIG: Record<DiceFaceKey, DiceFaceMeta> = {
  right_1: {
    key: 'right_1',
    type: 'right',
    value: 1,
    direction: 'right',
    labelShort: '1 ➔',
  },
  left_1: {
    key: 'left_1',
    type: 'left',
    value: 1,
    direction: 'left',
    labelShort: '1 ⬅',
  },
  right_2: {
    key: 'right_2',
    type: 'right',
    value: 1,
    direction: 'right',
    labelShort: '1 ➔',
  },
  left_2: {
    key: 'left_2',
    type: 'left',
    value: 1,
    direction: 'left',
    labelShort: '1 ⬅',
  },
  double: {
    key: 'double',
    type: 'double',
    value: 2,
    direction: 'both',
    labelShort: '2 (⇆)',
  },
  zero: {
    key: 'zero',
    type: 'zero',
    value: 0,
    labelShort: '0',
  },
};

export const DICE_FACES: DiceFaceKey[] = [
  'right_1',
  'left_1',
  'right_2',
  'left_2',
  'double',
  'zero',
];

const NON_ZERO_DICE_FACES: DiceFaceKey[] = [
  'right_1',
  'left_1',
  'right_2',
  'left_2',
  'double',
];

// Estrazione pesata: faccia '0' con probabilità esatta 1/8 (12,5%), le altre 5 facce equiprobabili (7/40 = 17,5% ciascuna)
function pickWeightedDiceFace(): DiceFaceKey {
  if (Math.random() < 1 / 8) return 'zero';
  return NON_ZERO_DICE_FACES[Math.floor(Math.random() * NON_ZERO_DICE_FACES.length)];
}

interface FinaleDomandaItem {
  numero: number;
  tempo?: 'presente' | 'passato' | 'futuro' | string;
  testo: string;
  risposta?: string;
}

export function normalizeDieFaceKey(raw: any): DiceFaceKey | null {
  if (!raw) return null;
  if (raw in DICE_FACES_CONFIG) return raw as DiceFaceKey;
  if (raw === 'right') return 'right_1';
  if (raw === 'left') return 'left_1';
  if (raw === 'both') return 'double';
  if (raw === 'self') return 'zero';
  return null;
}

interface TeamVisualMeta {
  id: TeamId;
  defaultName: string;
  colorName: string;
  colorHex: string;
  colorNeon: string;
  colorGlow: string;
  spotlightGlow: string;
}

const TEAMS_CONFIG: Record<TeamId, TeamVisualMeta> = {
  1: {
    id: 1,
    defaultName: 'SQUADRA 1',
    colorName: 'Rosso',
    colorHex: '#ef4444',
    colorNeon: '#ff3344',
    colorGlow: 'rgba(239, 68, 68, 0.7)',
    spotlightGlow: 'radial-gradient(ellipse at 50% 50%, rgba(239, 68, 68, 0.35) 0%, rgba(239, 68, 68, 0.1) 45%, transparent 70%)',
  },
  2: {
    id: 2,
    defaultName: 'SQUADRA 2',
    colorName: 'Blu',
    colorHex: '#3b82f6',
    colorNeon: '#00b4d8',
    colorGlow: 'rgba(59, 130, 246, 0.7)',
    spotlightGlow: 'radial-gradient(ellipse at 50% 50%, rgba(0, 180, 216, 0.35) 0%, rgba(59, 130, 246, 0.1) 45%, transparent 70%)',
  },
  3: {
    id: 3,
    defaultName: 'SQUADRA 3',
    colorName: 'Verde',
    colorHex: '#10b981',
    colorNeon: '#05f190',
    colorGlow: 'rgba(16, 185, 129, 0.7)',
    spotlightGlow: 'radial-gradient(ellipse at 50% 50%, rgba(16, 185, 129, 0.35) 0%, rgba(5, 241, 144, 0.1) 45%, transparent 70%)',
  },
};

// 4 Generic Universal Bonuses (adaptable to ANY background theme)
const BONUS_CONFIGS = [
  { key: 'dado', label: 'DADO', sublabel: 'Rilancio', type: 'dice' },
  { key: 'switch', label: 'SWITCH', sublabel: 'Cambio', type: 'switch' },
  { key: 'arco', label: 'ARCO', sublabel: 'Attacco', type: 'bow' },
  { key: 'scudo', label: 'SCUDO', sublabel: 'Difesa', type: 'shield' },
];

// Audio synthesizer for zero-dependency sounds (solo relatore o sandbox)
function playSound(type: 'roll' | 'land' | 'correct' | 'wrong' | 'eliminate' | 'wipeout' | 'victory'): AudioContext | null {
  if (typeof window !== 'undefined') {
    const mode = new URLSearchParams(window.location.search).get('mode');
    if (
      mode === 'games' ||
      mode === 'scores' ||
      mode === 'broadcast' ||
      mode === 'broadcast-hud' ||
      mode === 'ipad' ||
      mode === 'obs-remote'
    ) {
      return null;
    }
  }
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    if (type === 'roll') {
      for (let i = 0; i < 7; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220 + Math.random() * 280, now + i * 0.12);
        gain.gain.setValueAtTime(0.09, now + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.12 + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.12);
        osc.stop(now + i * 0.12 + 0.09);
      }
    } else if (type === 'land') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.2);
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.32);
    } else if (type === 'correct') {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.2, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.38);
      });
    } else if (type === 'wrong') {
      [280, 220, 160].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now + idx * 0.1);
        gain.gain.setValueAtTime(0.18, now + idx * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.1);
        osc.stop(now + idx * 0.1 + 0.3);
      });
    } else if (type === 'eliminate') {
      // 1. Descending slide (falling into water)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(100, now + 0.28);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.31);

      // 2. Water splash noise burst
      try {
        const bufferSize = Math.floor(ctx.sampleRate * 0.22);
        const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const output = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
        }
        const whiteNoise = ctx.createBufferSource();
        whiteNoise.buffer = noiseBuffer;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(850, now + 0.2);
        filter.Q.setValueAtTime(2.2, now + 0.2);

        const noiseGain = ctx.createGain();
        noiseGain.gain.setValueAtTime(0.26, now + 0.2);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

        whiteNoise.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(ctx.destination);
        whiteNoise.start(now + 0.2);
      } catch {}

      // 3. Water bubble "bloop"
      const bubble = ctx.createOscillator();
      const bubbleGain = ctx.createGain();
      bubble.type = 'sine';
      bubble.frequency.setValueAtTime(240, now + 0.26);
      bubble.frequency.exponentialRampToValueAtTime(480, now + 0.42);
      bubbleGain.gain.setValueAtTime(0.2, now + 0.26);
      bubbleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      bubble.connect(bubbleGain);
      bubbleGain.connect(ctx.destination);
      bubble.start(now + 0.26);
      bubble.stop(now + 0.49);
    } else if (type === 'wipeout') {
      // Dramatic, cinematic team wipeout sound
      // 1. Deep sub-bass boom
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(160, now);
      subOsc.frequency.exponentialRampToValueAtTime(36, now + 0.7);
      subGain.gain.setValueAtTime(0.35, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
      subOsc.connect(subGain);
      subGain.connect(ctx.destination);
      subOsc.start(now);
      subOsc.stop(now + 0.8);

      // 2. Descending cyber glitch power-down
      const buzzOsc = ctx.createOscillator();
      const buzzGain = ctx.createGain();
      buzzOsc.type = 'sawtooth';
      buzzOsc.frequency.setValueAtTime(320, now);
      buzzOsc.frequency.exponentialRampToValueAtTime(55, now + 0.55);
      buzzGain.gain.setValueAtTime(0.2, now);
      buzzGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      buzzOsc.connect(buzzGain);
      buzzGain.connect(ctx.destination);
      buzzOsc.start(now);
      buzzOsc.stop(now + 0.65);

      // 3. Dissonant alert hit
      [440, 466].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(freq, now + 0.05);
        gain.gain.setValueAtTime(0.08, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + 0.05);
        osc.stop(now + 0.48);
      });
    } else if (type === 'victory') {
      // Grand celebratory victory fanfare arpeggio
      const notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.12);
        gain.gain.setValueAtTime(0.24, now + idx * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.65);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.12);
        osc.stop(now + idx * 0.12 + 0.7);
      });
      // Golden shimmering sparkle
      for (let s = 0; s < 10; s++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1200 + Math.random() * 1400, now + 0.8 + s * 0.08);
        gain.gain.setValueAtTime(0.09, now + 0.8 + s * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8 + s * 0.08 + 0.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + 0.8 + s * 0.08);
        osc.stop(now + 0.8 + s * 0.08 + 0.22);
      }
    }
    return ctx;
  } catch {
    return null;
  }
}

function getNextTeam(team: TeamId, dir: 'left' | 'right'): TeamId {
  if (dir === 'right') return (team === 3 ? 1 : team + 1) as TeamId;
  return (team === 1 ? 3 : team - 1) as TeamId;
}

function normalizeStartingMembers(scores: number[] | null): Record<TeamId, number> {
  const base: Record<TeamId, number> = { 1: 6, 2: 5, 3: 3 };
  if (!scores || scores.length < 3) return base;
  const ranking = scores
    .map((score, index) => ({ teamId: (index + 1) as TeamId, score: Number(score) || 0 }))
    .sort((a, b) => b.score - a.score);

  const first = ranking[0];
  const second = ranking[1];
  const third = ranking[2];

  // Distacco di punti della seconda squadra rispetto alla prima squadra
  const diffFromFirst = Math.max(0, first.score - second.score);

  // Calcolo omini per la seconda squadra in base al distacco dalla prima:
  // - Meno di 3000 pt di distacco: 6 omini
  // - Distacco tra 3000 pt e 15000 pt: 5 omini
  // - Distacco maggiore di 15000 pt: 4 omini
  let secondTeamPawns = 5;
  if (diffFromFirst < 3000) {
    secondTeamPawns = 6;
  } else if (diffFromFirst <= 15000) {
    secondTeamPawns = 5;
  } else {
    secondTeamPawns = 4;
  }

  return {
    [first.teamId]: 6,
    [second.teamId]: secondTeamPawns,
    [third.teamId]: 3,
  } as Record<TeamId, number>;
}

// Stylized Omino Pawn component matching omini.jpg with hilarious splash-sink animation
function OminoFigure({
  color,
  neonColor,
  active,
  isDrowning,
  onClick,
}: {
  color: string;
  neonColor: string;
  active: boolean;
  isDrowning?: boolean;
  onClick: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`cursor-pointer select-none transform transition-all ${
        isDrowning
          ? 'z-40 pointer-events-none'
          : active
          ? 'opacity-100 scale-100 hover:scale-115 hover:-translate-y-1.5 duration-300'
          : 'opacity-0 scale-50 pointer-events-none duration-500'
      }`}
      style={{
        animation: isDrowning ? 'omino-splash-sink 1.15s cubic-bezier(0.3, 0, 0.2, 1) forwards' : undefined,
        filter: active || isDrowning
          ? `drop-shadow(0 0 10px ${neonColor}) drop-shadow(0 0 4px ${color})`
          : 'none',
      }}
      title={active ? 'Clicca per eliminare omino' : ''}
    >
      <svg
        width="46"
        height="66"
        viewBox="0 0 40 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        <defs>
          <linearGradient id={`omino-grad-${color.replace('#', '')}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
            <stop offset="35%" stopColor={color} />
            <stop offset="100%" stopColor={color} stopOpacity="0.95" />
          </linearGradient>
        </defs>

        {/* Head */}
        <circle
          cx="20"
          cy="11"
          r="8.5"
          fill={`url(#omino-grad-${color.replace('#', '')})`}
          stroke="#000000"
          strokeWidth="2.5"
        />

        {/* Torso, Shoulders, Arms, and Separated Legs (exact omini.jpg silhouette) */}
        <path
          d="M 12 24 C 14 22, 26 22, 28 24 C 31 26, 33 32, 33 40 C 33 42, 31 43, 29 42 C 28 40, 28 34, 27 32 L 26 48 L 26 62 C 26 63.8, 22 63.8, 22 62 L 21 46 L 19 46 L 18 62 C 18 63.8, 14 63.8, 14 62 L 14 48 L 13 32 C 12 34, 12 40, 11 42 C 9 43, 7 42, 7 40 C 7 32, 9 26, 12 24 Z"
          fill={`url(#omino-grad-${color.replace('#', '')})`}
          stroke="#000000"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        {/* Chest Specular Glow */}
        <ellipse cx="20" cy="29" rx="3.5" ry="6" fill="#ffffff" opacity="0.4" />
      </svg>
    </div>
  );
}

// 3D Isometric Floating Cube Pedestal with mathematically exact projections & water immersion
function PedestalCube({
  number,
  color,
  neonColor,
  hasOmino,
  isAssigned,
  onToggle,
}: {
  number: number;
  color: string;
  neonColor: string;
  hasOmino: boolean;
  isAssigned: boolean;
  onToggle: () => void;
}) {
  const [isDrowning, setIsDrowning] = useState(false);
  const prevHasOmino = useRef(hasOmino);

  useEffect(() => {
    if (prevHasOmino.current && !hasOmino && isAssigned) {
      setIsDrowning(true);
      const timer = setTimeout(() => {
        setIsDrowning(false);
      }, 1200);
      return () => clearTimeout(timer);
    }
    prevHasOmino.current = hasOmino;
  }, [hasOmino, isAssigned]);

  return (
    <div
      onClick={onToggle}
      className={`relative flex flex-col items-center cursor-pointer group transition-all duration-300 ${
        isAssigned ? 'opacity-100' : 'opacity-20 pointer-events-none'
      }`}
      style={{ width: '88px' }}
      title={`Cubo #${number} — Clicca per cambiare stato omino`}
    >
      {/* Omino standing on top face */}
      <div className="h-[68px] flex items-end justify-center mb-[-14px] z-20 relative">
        <OminoFigure
          color={color}
          neonColor={neonColor}
          active={hasOmino && isAssigned}
          isDrowning={isDrowning}
          onClick={onToggle}
        />

        {/* Water Splash Burst, Comic Text & Air Bubbles upon elimination */}
        {isDrowning && (
          <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-end z-30">
            {/* Pop comic text */}
            <span
              className="absolute -top-3 text-[11px] font-black italic tracking-widest text-cyan-200 drop-shadow-[0_0_10px_#00e5ff] uppercase"
              style={{ animation: 'splash-text-pop 1.1s ease-out forwards' }}
            >
              SPLASH!
            </span>

            {/* Splash water droplet crown */}
            <svg
              width="64"
              height="40"
              viewBox="0 0 64 40"
              className="overflow-visible absolute -bottom-1"
              style={{ animation: 'water-splash-burst 1s ease-out forwards' }}
            >
              <circle cx="12" cy="22" r="2.8" fill="#38bdf8" />
              <circle cx="22" cy="10" r="3.2" fill="#e0f2fe" />
              <circle cx="32" cy="6" r="3.5" fill="#e0f2fe" />
              <circle cx="42" cy="10" r="3.2" fill="#e0f2fe" />
              <circle cx="52" cy="22" r="2.8" fill="#38bdf8" />
              <circle cx="18" cy="6" r="2.2" fill="#7dd3fc" />
              <circle cx="46" cy="6" r="2.2" fill="#7dd3fc" />
              <path
                d="M 10 32 Q 18 10 24 24 Q 32 4 40 24 Q 46 10 54 32"
                stroke="#bae6fd"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
              />
            </svg>

            {/* Rising bubbles */}
            <span
              className="absolute bottom-2 left-1 text-sm select-none"
              style={{ animation: 'float-bubble 1.1s ease-out 0.15s forwards' }}
            >
              🫧
            </span>
            <span
              className="absolute bottom-5 right-1 text-xs select-none"
              style={{ animation: 'float-bubble 1s ease-out 0.3s forwards' }}
            >
              🫧
            </span>
          </div>
        )}
      </div>

      {/* 3D Isometric Cube with Exact Parallel Geometry */}
      <div className="relative w-[84px] h-[70px] z-10">
        <svg
          width="84"
          height="70"
          viewBox="0 0 84 70"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="overflow-visible"
        >
          <defs>
            <filter id={`cube-glow-${number}-${color.replace('#', '')}`} x="-25%" y="-25%" width="150%" height="150%">
              <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor={hasOmino ? neonColor : 'rgba(255,255,255,0.1)'} floodOpacity="0.85" />
            </filter>
            <linearGradient id={`cube-top-grad-${color.replace('#', '')}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={color} stopOpacity={hasOmino ? '0.75' : '0.12'} />
              <stop offset="100%" stopColor="#ffffff" stopOpacity={hasOmino ? '0.45' : '0.05'} />
            </linearGradient>
            <linearGradient id={`cube-front-grad-${color.replace('#', '')}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={color} stopOpacity={hasOmino ? '0.85' : '0.18'} />
              <stop offset="100%" stopColor="#000000" stopOpacity={hasOmino ? '0.88' : '0.65'} />
            </linearGradient>
            <linearGradient id={`cube-side-grad-${color.replace('#', '')}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={color} stopOpacity={hasOmino ? '0.6' : '0.12'} />
              <stop offset="100%" stopColor="#000000" stopOpacity={hasOmino ? '0.92' : '0.75'} />
            </linearGradient>
          </defs>

          {/* Water Lagoon Ripples encircling the cube base (just like omini.jpg!) */}
          <ellipse
            cx="38"
            cy="62"
            rx="40"
            ry="8"
            stroke="rgba(56, 189, 248, 0.45)"
            strokeWidth="1.4"
            fill="rgba(6, 182, 212, 0.12)"
          />
          <ellipse
            cx="38"
            cy="62"
            rx="27"
            ry="5.5"
            stroke="rgba(125, 211, 252, 0.65)"
            strokeWidth="1.2"
            fill="none"
          />

          {/* Drowning water shockwave ping */}
          {isDrowning && (
            <ellipse
              cx="38"
              cy="62"
              rx="26"
              ry="5.5"
              stroke="#38bdf8"
              strokeWidth="2.5"
              fill="rgba(56, 189, 248, 0.3)"
              className="animate-ping"
            />
          )}

          {/* Water reflection & glow ripple under cube */}
          {hasOmino && (
            <ellipse
              cx="35"
              cy="64"
              rx="36"
              ry="7.5"
              fill={color}
              opacity="0.45"
              className="animate-pulse"
            />
          )}

          {/* Top Face: Exactly aligned with Front Face corners (6,16 and 64,16) and parallel depth offset (+14, -12) */}
          <polygon
            points="6,16 64,16 78,4 20,4"
            fill={`url(#cube-top-grad-${color.replace('#', '')})`}
            stroke={hasOmino ? neonColor : 'rgba(255,255,255,0.2)'}
            strokeWidth={hasOmino ? '2' : '1'}
          />

          {/* Right/Side Face: Connected perfectly at 64,16 and 78,4 */}
          <polygon
            points="64,16 78,4 78,50 64,62"
            fill={`url(#cube-side-grad-${color.replace('#', '')})`}
            stroke={hasOmino ? neonColor : 'rgba(255,255,255,0.2)'}
            strokeWidth={hasOmino ? '2' : '1'}
          />

          {/* Front Face: Perfect vertical elevation rectangle from 6,16 to 64,62 */}
          <polygon
            points="6,16 64,16 64,62 6,62"
            fill={`url(#cube-front-grad-${color.replace('#', '')})`}
            stroke={hasOmino ? neonColor : 'rgba(255,255,255,0.25)'}
            strokeWidth={hasOmino ? '2.4' : '1'}
            filter={hasOmino ? `url(#cube-glow-${number}-${color.replace('#', '')})` : undefined}
          />

          {/* Front Edge Bevel Highlight */}
          {hasOmino && (
            <line
              x1="8"
              y1="18"
              x2="62"
              y2="18"
              stroke="#ffffff"
              strokeWidth="1.2"
              strokeOpacity="0.65"
            />
          )}

          {/* Bold White Number Centered on Front Face */}
          <text
            x="35"
            y="47"
            textAnchor="middle"
            fill="#ffffff"
            fontSize="28"
            fontWeight="900"
            fontFamily="system-ui, -apple-system, sans-serif"
            opacity={hasOmino ? '1' : '0.25'}
            style={{
              filter: hasOmino ? 'drop-shadow(0 2px 5px rgba(0,0,0,0.9))' : 'none',
            }}
          >
            {number}
          </text>
        </svg>
      </div>
    </div>
  );
}

// Roman Imperial Bronze & Gold Bonus Shield / Crest Plaque (in tema Colosseo / Naumachia)
function GenericBonusMonitor({
  label,
  sublabel,
  type,
  active,
  teamColor = '#f59e0b',
  onToggle,
}: {
  label: string;
  sublabel: string;
  type: string;
  active: boolean;
  teamColor?: string;
  onToggle: () => void;
}) {
  const uid = useId().replace(/:/g, '');
  const goldGradId = `roman-gold-${uid}`;
  const crimsonGradId = `roman-accent-${uid}`;

  return (
    <div className="flex flex-col items-center">
      {/* Catena in bronzo e anello dorato stile stendardo romano (h-6 totale) */}
      <div className="h-6 flex flex-col items-center justify-end relative">
        <div
          className={`w-2.5 h-2.5 rounded-full border-2 -mb-0.5 ${
            active
              ? 'border-amber-300 bg-amber-500/40 shadow-[0_0_8px_rgba(251,191,36,0.8)]'
              : 'border-stone-500 bg-stone-800/70'
          }`}
        />
        <div
          className={`w-[3px] h-3.5 rounded-full ${
            active
              ? 'bg-gradient-to-b from-amber-200 via-amber-500 to-amber-800'
              : 'bg-gradient-to-b from-stone-500 to-stone-700'
          }`}
        />
        <div
          className={`w-4 h-1 rounded-sm ${
            active ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.7)]' : 'bg-stone-600'
          }`}
        />
      </div>

      {/* Scudo / Medaglione Imperiale Romano in Bronzo, Oro e Travertino */}
      <button
        type="button"
        onClick={onToggle}
        className={`group relative w-[72px] sm:w-[84px] h-[80px] rounded-t-xl rounded-b-[1.35rem] border-[2.5px] transition-all duration-300 flex flex-col items-center justify-center py-1 cursor-pointer overflow-hidden backdrop-blur-md ${
          active
            ? 'hover:scale-[1.08] active:scale-95'
            : 'opacity-40 grayscale hover:opacity-60'
        }`}
        style={{
          background: active
            ? 'linear-gradient(175deg, rgba(120, 53, 15, 0.92) 0%, rgba(41, 24, 12, 0.96) 52%, rgba(18, 11, 7, 0.98) 100%)'
            : 'linear-gradient(175deg, rgba(38, 34, 30, 0.88) 0%, rgba(18, 16, 15, 0.94) 100%)',
          borderColor: active ? '#fcd34d' : 'rgba(168, 162, 158, 0.35)',
          boxShadow: active
            ? '0 0 22px rgba(245, 158, 11, 0.72), 0 8px 18px rgba(0, 0, 0, 0.85), inset 0 1px 10px rgba(253, 224, 71, 0.45)'
            : '0 4px 10px rgba(0, 0, 0, 0.6)',
        }}
        title={`Bonus ${label} (${sublabel}): ${active ? 'Disponibile (clicca per spendere)' : 'Utilizzato (clicca per ripristinare)'}`}
      >
        {/* Cornice interna incisa dorata + gemma superiore con colore squadra */}
        <div
          className={`absolute inset-[3px] rounded-t-[9px] rounded-b-[1.1rem] border pointer-events-none ${
            active ? 'border-amber-200/45' : 'border-stone-500/20'
          }`}
        />

        {/* Fregio/Barra superiore stendardo con riflesso colore squadra */}
        <div
          className="absolute top-0 inset-x-0 h-1.5 opacity-90 pointer-events-none"
          style={{
            background: active
              ? `linear-gradient(90deg, #b45309 0%, ${teamColor} 50%, #b45309 100%)`
              : 'rgba(87, 83, 78, 0.5)',
          }}
        />

        {/* Gemma / Sigillo luminoso attivo */}
        <div
          className={`absolute top-2 right-2 w-2 h-2 rounded-full pointer-events-none ${
            active
              ? 'bg-amber-300 shadow-[0_0_8px_#fde047,0_0_14px_#f59e0b] animate-pulse'
              : 'bg-stone-600'
          }`}
        />

        {/* Emblema vettoriale ingrandito scolpito oro/bronzo imperiale (senza scritta) */}
        <div
          className={`relative z-10 flex items-center justify-center transition-transform duration-300 ${
            active ? 'group-hover:scale-110' : 'opacity-65'
          }`}
          style={{
            filter: active
              ? 'drop-shadow(0 2px 6px rgba(0,0,0,0.9)) drop-shadow(0 0 10px rgba(251,191,36,0.65))'
              : 'drop-shadow(0 1px 2px rgba(0,0,0,0.8))',
          }}
        >
          {type === 'dice' && (
            <svg width="52" height="52" viewBox="0 0 36 36" fill="none">
              <defs>
                <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fef3c7" />
                  <stop offset="45%" stopColor="#fbbf24" />
                  <stop offset="100%" stopColor="#b45309" />
                </linearGradient>
              </defs>
              {/* Corona di rilancio circolare attorno al dado d'avorio/oro */}
              <path
                d="M 7 10 A 14 14 0 0 1 29 10"
                stroke="#fde68a"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray="3 2"
              />
              <polygon points="18,6 30,12 18,18 6,12" fill="#fef3c7" stroke="#451a03" strokeWidth="1.6" strokeLinejoin="round" />
              <polygon points="6,12 18,18 18,31 6,25" fill={`url(#${goldGradId})`} stroke="#451a03" strokeWidth="1.6" strokeLinejoin="round" />
              <polygon points="30,12 18,18 18,31 30,25" fill="#d97706" stroke="#451a03" strokeWidth="1.6" strokeLinejoin="round" />
              <circle cx="18" cy="12" r="2" fill="#451a03" />
              <circle cx="10.5" cy="18.5" r="1.7" fill="#451a03" />
              <circle cx="14" cy="24.5" r="1.7" fill="#451a03" />
              <circle cx="22" cy="21" r="1.6" fill="#fef3c7" />
              <circle cx="26" cy="18" r="1.6" fill="#fef3c7" />
              <circle cx="24" cy="24.5" r="1.6" fill="#fef3c7" />
            </svg>
          )}

          {type === 'switch' && (
            <svg width="52" height="52" viewBox="0 0 36 36" fill="none">
              <defs>
                <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fef9c3" />
                  <stop offset="50%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#92400e" />
                </linearGradient>
              </defs>
              {/* Scudo/Anello di scambio con doppie frecce imperiali dorate */}
              <circle cx="18" cy="18" r="14" fill="rgba(180,83,9,0.25)" stroke="#fbbf24" strokeWidth="1.5" strokeOpacity="0.6" />
              <path
                d="M 7 13 H 25 M 21 8.5 L 27.5 13 L 21 17.5"
                stroke={`url(#${goldGradId})`}
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M 29 23 H 11 M 15 18.5 L 8.5 23 L 15 27.5"
                stroke="#fef3c7"
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}

          {type === 'bow' && (
            <svg width="52" height="52" viewBox="0 0 36 36" fill="none">
              <defs>
                <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fef3c7" />
                  <stop offset="50%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#78350f" />
                </linearGradient>
                <linearGradient id={crimsonGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#fca5a5" />
                  <stop offset="100%" stopColor="#ef4444" />
                </linearGradient>
              </defs>
              {/* Arco romano dorato e freccia da guerra */}
              <path
                d="M 11 5 C 24 6, 28 13, 28 18 C 28 23, 24 30, 11 31"
                stroke={`url(#${goldGradId})`}
                strokeWidth="3.8"
                strokeLinecap="round"
              />
              <line x1="11" y1="5.5" x2="11" y2="30.5" stroke="#fef3c7" strokeWidth="1.5" strokeOpacity="0.9" />
              <line x1="6" y1="18" x2="30" y2="18" stroke="#fde68a" strokeWidth="2.8" strokeLinecap="round" />
              <polygon points="33,18 25,13.5 27,18 25,22.5" fill="#fef08a" stroke="#451a03" strokeWidth="1" />
              <polygon points="5,15.5 9,18 5,20.5 7,18" fill={`url(#${crimsonGradId})`} />
            </svg>
          )}

          {type === 'shield' && (
            <svg width="52" height="52" viewBox="0 0 36 36" fill="none">
              <defs>
                <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fef3c7" />
                  <stop offset="45%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#92400e" />
                </linearGradient>
                <linearGradient id={crimsonGradId} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#dc2626" />
                  <stop offset="100%" stopColor="#7f1d1d" />
                </linearGradient>
              </defs>
              {/* Scutum legionario romano con bordo oro e umbone centrale */}
              <path
                d="M 8 6 Q 18 3.5 28 6 L 28 19 C 28 26 22 30.5 18 32.5 C 14 30.5 8 26 8 19 Z"
                fill={`url(#${crimsonGradId})`}
                stroke={`url(#${goldGradId})`}
                strokeWidth="2.8"
                strokeLinejoin="round"
              />
              {/* Nervature imperiali & umbone centrale dorato */}
              <line x1="18" y1="6" x2="18" y2="31" stroke="#fcd34d" strokeWidth="1.8" strokeOpacity="0.85" />
              <line x1="9" y1="17" x2="27" y2="17" stroke="#fcd34d" strokeWidth="1.8" strokeOpacity="0.85" />
              <circle cx="18" cy="17" r="4.5" fill={`url(#${goldGradId})`} stroke="#451a03" strokeWidth="1.4" />
              <circle cx="18" cy="17" r="1.6" fill="#fef3c7" />
            </svg>
          )}
        </div>

        {/* Timbro spento / usato */}
        {!active && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/65 backdrop-blur-[1px]">
            <span className="-rotate-12 text-[10px] font-black uppercase tracking-widest text-red-200 border-2 border-red-500/70 px-1.5 py-0.5 rounded bg-red-950/90 shadow-md">
              USATO
            </span>
          </div>
        )}
      </button>
    </div>
  );
}

// Component to render the symbol for each face: pure numbers and arrows, NO words!
function DiceFaceContent({ faceType }: { faceType: DiceFaceType }) {
  if (faceType === 'zero') {
    return (
      <div className="flex items-center justify-center h-full w-full">
        <span className="text-4xl font-black text-white drop-shadow-[0_0_14px_rgba(52,211,153,0.9)] tracking-tight">
          0
        </span>
      </div>
    );
  }

  if (faceType === 'right') {
    return (
      <div className="flex items-center justify-center gap-2 h-full w-full px-1">
        <span className="text-3xl font-black text-white drop-shadow-[0_0_10px_rgba(0,229,255,0.9)]">
          1
        </span>
        <svg
          width="26"
          height="20"
          viewBox="0 0 26 20"
          fill="none"
          className="text-cyan-400 drop-shadow-[0_0_10px_#00e5ff]"
        >
          <path
            d="M 3 10 L 22 10 M 14 3 L 22 10 L 14 17"
            stroke="currentColor"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  if (faceType === 'left') {
    return (
      <div className="flex items-center justify-center gap-2 h-full w-full px-1">
        <svg
          width="26"
          height="20"
          viewBox="0 0 26 20"
          fill="none"
          className="text-blue-400 drop-shadow-[0_0_10px_#3b82f6]"
        >
          <path
            d="M 23 10 L 4 10 M 12 3 L 4 10 L 12 17"
            stroke="currentColor"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="text-3xl font-black text-white drop-shadow-[0_0_10px_rgba(59,130,246,0.9)]">
          1
        </span>
      </div>
    );
  }

  // Type: 'double' (Number 2 and two stacked arrows: one pointing right and one pointing left)
  return (
    <div className="flex items-center justify-center gap-2.5 h-full w-full px-1">
      <span className="text-3xl font-black text-white drop-shadow-[0_0_12px_rgba(245,158,11,0.9)]">
        2
      </span>
      <div className="flex flex-col items-center gap-1.5 text-amber-400 drop-shadow-[0_0_10px_#f59e0b]">
        {/* Freccia Destra (->) */}
        <svg width="24" height="10" viewBox="0 0 24 10" fill="none">
          <path
            d="M 3 5 L 20 5 M 14 1.5 L 20 5 L 14 8.5"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {/* Freccia Sinistra (<-) */}
        <svg width="24" height="10" viewBox="0 0 24 10" fill="none">
          <path
            d="M 21 5 L 4 5 M 10 1.5 L 4 5 L 10 8.5"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}

// 3D Prominent Rolling Dice Console (6 3D faces without words)
function ProminentDice3D({
  rolling,
  isResolving = false,
  targetFace,
  rollId = 0,
  onRoll,
  canRollBonus,
  onUseBonusRoll,
  hidePrompt = false,
}: {
  rolling: boolean;
  isResolving?: boolean;
  targetFace: DiceFaceKey | null;
  rollId?: number;
  onRoll: () => void;
  canRollBonus: boolean;
  onUseBonusRoll: () => void;
  hidePrompt?: boolean;
}) {
  const rollCountRef = useRef(0);
  const lastSpunRollIdRef = useRef<number>(0);

  const faceAngles: Record<DiceFaceKey, { x: number; y: number; z: number }> = useMemo(
    () => ({
      right_1: { x: 0, y: 0, z: 0 },
      left_1: { x: 0, y: 180, z: 0 },
      right_2: { x: 0, y: -90, z: 0 },
      left_2: { x: 0, y: 90, z: 0 },
      double: { x: -90, y: 0, z: 0 },
      zero: { x: 90, y: 0, z: 0 },
    }),
    []
  );

  const [rotation, setRotation] = useState<{ x: number; y: number; z: number }>(() => {
    if (targetFace && faceAngles[targetFace]) {
      return faceAngles[targetFace];
    }
    return { x: -20, y: 30, z: -5 };
  });

  useEffect(() => {
    if (!targetFace) return;
    const angle = faceAngles[targetFace];
    if (!angle) return;

    if (rolling) {
      if (rollId !== 0 && rollId === lastSpunRollIdRef.current) return;
      lastSpunRollIdRef.current = rollId;
      rollCountRef.current += 1;
      const nextCount = rollCountRef.current;
      setRotation({
        x: angle.x + 360 * 3 * nextCount,
        y: angle.y + 360 * 4 * nextCount,
        z: angle.z + 360 * 2 * nextCount,
      });
    } else if (rollId === 0 || rollId === lastSpunRollIdRef.current) {
      const count = rollCountRef.current;
      setRotation({
        x: angle.x + 360 * 3 * count,
        y: angle.y + 360 * 4 * count,
        z: angle.z + 360 * 2 * count,
      });
    }
  }, [rolling, targetFace, rollId, faceAngles]);

  return (
    <div className="flex flex-col items-center gap-2">
      {/* 3D Cube Viewport (Clickable directly to roll) */}
      <div
        onClick={rolling || isResolving ? undefined : onRoll}
        className={`relative w-28 h-28 select-none group [perspective:1000px] shrink-0 transition-transform ${
          isResolving ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:scale-105 active:scale-95'
        }`}
        title={isResolving ? 'Passaggio turno in corso...' : 'Clicca direttamente sul dado per lanciarlo!'}
      >
        <div className="absolute inset-0 rounded-full bg-cyan-500/25 blur-xl group-hover:bg-cyan-500/45 transition-all pointer-events-none" />

        <div
          className="relative w-full h-full [transform-style:preserve-3d] transition-transform duration-[1200ms] ease-out"
          style={{
            transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg) rotateZ(${rotation.z}deg)`,
          }}
        >
          {/* Face 1: RIGHT 1 (Front) -> 1 e freccia a dx */}
          <div className="absolute inset-1.5 rounded-2xl border-2 border-cyan-400 bg-gradient-to-br from-slate-900 via-slate-950 to-cyan-950 flex items-center justify-center shadow-[inset_0_0_18px_rgba(0,229,255,0.45)] [transform:translateZ(44px)]">
            <DiceFaceContent faceType="right" />
          </div>

          {/* Face 2: LEFT 1 (Back) -> 1 e freccia a sx */}
          <div className="absolute inset-1.5 rounded-2xl border-2 border-blue-400 bg-gradient-to-br from-slate-900 via-slate-950 to-blue-950 flex items-center justify-center shadow-[inset_0_0_18px_rgba(59,130,246,0.45)] [transform:rotateY(180deg)_translateZ(44px)]">
            <DiceFaceContent faceType="left" />
          </div>

          {/* Face 3: RIGHT 2 (Right) -> 1 e freccia a dx */}
          <div className="absolute inset-1.5 rounded-2xl border-2 border-cyan-400 bg-gradient-to-br from-slate-900 via-slate-950 to-cyan-950 flex items-center justify-center shadow-[inset_0_0_18px_rgba(0,229,255,0.45)] [transform:rotateY(90deg)_translateZ(44px)]">
            <DiceFaceContent faceType="right" />
          </div>

          {/* Face 4: LEFT 2 (Left) -> 1 e freccia a sx */}
          <div className="absolute inset-1.5 rounded-2xl border-2 border-blue-400 bg-gradient-to-br from-slate-900 via-slate-950 to-blue-950 flex items-center justify-center shadow-[inset_0_0_18px_rgba(59,130,246,0.45)] [transform:rotateY(-90deg)_translateZ(44px)]">
            <DiceFaceContent faceType="left" />
          </div>

          {/* Face 5: DOUBLE (Top) -> 2 con due frecce una sopra l'altra */}
          <div className="absolute inset-1.5 rounded-2xl border-2 border-amber-400 bg-gradient-to-br from-slate-900 via-slate-950 to-amber-950 flex items-center justify-center shadow-[inset_0_0_18px_rgba(245,158,11,0.45)] [transform:rotateX(90deg)_translateZ(44px)]">
            <DiceFaceContent faceType="double" />
          </div>

          {/* Face 6: ZERO (Bottom) -> 0 */}
          <div className="absolute inset-1.5 rounded-2xl border-2 border-emerald-400 bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950 flex items-center justify-center shadow-[inset_0_0_18px_rgba(52,211,153,0.45)] [transform:rotateX(-90deg)_translateZ(44px)]">
            <DiceFaceContent faceType="zero" />
          </div>
        </div>
      </div>

      {/* Subtle Hint & Bonus Re-roll (solo in visuale Relatore) */}
      {!hidePrompt && (
      <div className="flex flex-col items-center gap-1.5">
        {rolling ? (
          <span className="text-[10px] font-black uppercase tracking-widest text-cyan-300 animate-pulse flex items-center gap-1.5 bg-cyan-950/70 border border-cyan-400/40 px-3 py-1 rounded-full">
            <span className="animate-spin">🔄</span> ROTAZIONE...
          </span>
        ) : isResolving ? (
          <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 animate-pulse flex items-center gap-1.5 bg-amber-950/70 border border-amber-400/40 px-3 py-1 rounded-full">
            <span>⏳</span> PASSAGGIO TURNO...
          </span>
        ) : (
          <button
            type="button"
            onClick={onRoll}
            className="text-[10px] font-black uppercase tracking-wider text-cyan-200 hover:text-white bg-black/60 hover:bg-cyan-600/30 px-3 py-1 rounded-full border border-cyan-400/30 hover:border-cyan-300 transition-all cursor-pointer flex items-center gap-1 shadow-sm"
          >
            <span>🎲</span>
            <span>TOCCA PER LANCIARE</span>
          </button>
        )}

        {canRollBonus && (
          <button
            type="button"
            onClick={onUseBonusRoll}
            disabled={rolling || isResolving}
            className="px-3.5 py-1.5 rounded-xl font-black text-[10px] uppercase tracking-wider bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-black shadow-lg shadow-amber-500/35 hover:scale-105 active:scale-95 border border-amber-300 transition-all flex items-center gap-1.5 cursor-pointer animate-pulse disabled:opacity-40 disabled:pointer-events-none"
            title="Spendi il Bonus Dado per rilanciare"
          >
            <span>✨</span>
            <span>Rilancia (Bonus)</span>
          </button>
        )}
      </div>
      )}
    </div>
  );
}

export default function FinaleSquadre_Board({
  isPresenter: isPresenterProp,
  interactive = true,
}: { isPresenter?: boolean; interactive?: boolean } = {}) {
  const isGamesMode = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    if (
      mode === 'games' ||
      mode === 'scores' ||
      mode === 'broadcast' ||
      mode === 'broadcast-hud' ||
      mode === 'ipad' ||
      mode === 'obs-remote'
    ) {
      return true;
    }
    if (params.get('project') === 'true') return true;
    if (isPresenterProp !== undefined) return !isPresenterProp;
    return false;
  }, [isPresenterProp]);

  const gameData = useGameData() as {
    title?: string;
    subtitle?: string;
    sfondo?: string;
    numeroDomande?: number;
    domande?: FinaleDomandaItem[];
    audioCoppa?: string;
  } | null;

  const { scores, bonuses, toggleBonus } = useScores();

  // Starting member count per team (based on ranking: 6, 5, 3)
  const startingMembers = useMemo(() => normalizeStartingMembers(scores), [scores]);

  // Turn Order: starts with the team with fewest points (3rd place), then 2nd place, then 1st place
  const rankingOrder = useMemo(() => {
    const baseOrder: TeamId[] = [3, 2, 1];
    if (!scores || scores.length < 3) return baseOrder;
    const sorted = scores
      .map((score, index) => ({ teamId: (index + 1) as TeamId, score: Number(score) || 0 }))
      .sort((a, b) => b.score - a.score);
    // sorted[0] is 1st place, sorted[1] is 2nd place, sorted[2] is 3rd place
    const third = sorted[2]?.teamId ?? 3;
    const second = sorted[1]?.teamId ?? 2;
    const first = sorted[0]?.teamId ?? 1;
    return [third, second, first];
  }, [scores]);

  // Ranking and gap stats for display and tooltips
  const rankingStats = useMemo(() => {
    if (!scores || scores.length < 3) {
      return {
        firstTeamId: 1 as TeamId,
        secondTeamId: 2 as TeamId,
        thirdTeamId: 3 as TeamId,
        gapSecondFromFirst: 0,
      };
    }
    const sorted = scores
      .map((score, index) => ({ teamId: (index + 1) as TeamId, score: Number(score) || 0 }))
      .sort((a, b) => b.score - a.score);
    return {
      firstTeamId: sorted[0]?.teamId ?? (1 as TeamId),
      secondTeamId: sorted[1]?.teamId ?? (2 as TeamId),
      thirdTeamId: sorted[2]?.teamId ?? (3 as TeamId),
      gapSecondFromFirst: Math.max(0, (sorted[0]?.score ?? 0) - (sorted[1]?.score ?? 0)),
    };
  }, [scores]);

  // Synced States across Electron windows (defaults to 3rd place team with fewest points)
  const [activeTeam, setActiveTeam] = useSyncedState<TeamId>('playstate_finale_active_team', rankingOrder[0]);
  const [selectedDieFace, setSelectedDieFace] = useSyncedState<DiceFaceKey | null>(
    'playstate_finale_selected_face',
    null
  );
  const [dieTargetFace, setDieTargetFace] = useSyncedState<DiceFaceKey | null>(
    'playstate_finale_target_face',
    null
  );
  const [diceRollState, setDiceRollState] = useSyncedState<DiceRollState | null>(
    'playstate_finale_dice_roll',
    null
  );
  const [targetTeam, setTargetTeam] = useSyncedState<TeamId | 'both' | 'none' | null>(
    'playstate_finale_target_team',
    null
  );
  const [eliminatedQuestions, setEliminatedQuestions] = useSyncedState<number[]>(
    'playstate_finale_eliminated_questions',
    []
  );
  const [activeQuestionNum, setActiveQuestionNum] = useSyncedState<number | null>(
    'playstate_finale_active_question',
    null
  );
  const [showQuestionOnScreen, setShowQuestionOnScreen] = useSyncedState<boolean>(
    'playstate_finale_show_question_on_screen',
    false
  );
  const [eliminatedMembers, setEliminatedMembers] = useSyncedState<Record<TeamId, number[]>>(
    'playstate_finale_eliminated_members',
    { 1: [], 2: [], 3: [] }
  );
  const [bookedTeam, setBookedTeam] = useSyncedState<number | null>(
    'playstate_finale_squadre_booked_team',
    null
  );
  const prevBookedRef = useRef<number | null>(null);

  useEffect(() => {
    if (bookedTeam !== null && prevBookedRef.current !== bookedTeam) {
      if (interactive) {
        playTeamBookingSound();
      }
    }
    prevBookedRef.current = bookedTeam;
  }, [bookedTeam, interactive]);

  // Keyboard shortcut: 1, 2, 3 per prenotare un jolly, Esc/Backspace per sbloccare
  useEffect(() => {
    if (!interactive) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') {
        return;
      }
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        const teamNum = parseInt(e.key, 10);
        setBookedTeam(teamNum);
        localStorage.setItem('playstate_finale_squadre_booked_team', teamNum.toString());
        window.dispatchEvent(new Event('storage'));
        window.dispatchEvent(new CustomEvent('local-storage-update', {
          detail: { key: 'playstate_finale_squadre_booked_team', value: teamNum.toString() }
        }));
      } else if (e.key === 'Escape' || e.key === 'Backspace') {
        setBookedTeam(null);
        localStorage.removeItem('playstate_finale_squadre_booked_team');
        sendSerialReset();
        window.dispatchEvent(new Event('storage'));
        window.dispatchEvent(new CustomEvent('local-storage-update', {
          detail: { key: 'playstate_finale_squadre_booked_team', value: null }
        }));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [interactive, setBookedTeam]);

  const [rolling, setRolling] = useState(false);
  const rollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHandledRollIdRef = useRef<number | null>(null);

  // Sync dice roll animation across Presenter and Presentation windows
  useEffect(() => {
    let startFrame: number | null = null;

    if (!diceRollState) {
      if (rollTimerRef.current) {
        clearTimeout(rollTimerRef.current);
        rollTimerRef.current = null;
      }
      lastHandledRollIdRef.current = null;
      startFrame = requestAnimationFrame(() => setRolling(false));
      return () => {
        if (startFrame !== null) cancelAnimationFrame(startFrame);
      };
    }

    if (diceRollState.rollId === lastHandledRollIdRef.current) return;
    lastHandledRollIdRef.current = diceRollState.rollId;

    const elapsed = Date.now() - diceRollState.startedAt;
    if (elapsed < 0 || elapsed >= 1200) {
      startFrame = requestAnimationFrame(() => setRolling(false));
      return () => {
        if (startFrame !== null) cancelAnimationFrame(startFrame);
      };
    }

    const remaining = Math.max(100, 1200 - elapsed);
    if (interactive) {
      playSound('roll');
    }
    if (rollTimerRef.current) {
      clearTimeout(rollTimerRef.current);
    }
    startFrame = requestAnimationFrame(() => setRolling(true));
    rollTimerRef.current = setTimeout(() => {
      rollTimerRef.current = null;
      setRolling(false);
      if (interactive) {
        playSound('land');
      }
    }, remaining);

    return () => {
      if (startFrame !== null) cancelAnimationFrame(startFrame);
    };
  }, [diceRollState, interactive]);

  useEffect(() => {
    return () => {
      if (rollTimerRef.current) {
        clearTimeout(rollTimerRef.current);
      }
    };
  }, []);

  const clearDiceState = useCallback(() => {
    if (rollTimerRef.current) {
      clearTimeout(rollTimerRef.current);
      rollTimerRef.current = null;
    }
    lastHandledRollIdRef.current = null;
    setRolling(false);
    setDiceRollState(null);
    setSelectedDieFace(null);
    setDieTargetFace(null);
    setTargetTeam(null);
  }, [setDiceRollState, setSelectedDieFace, setDieTargetFace, setTargetTeam]);
  const [syncedTeamNames] = useSyncedState<string[] | null>('playstate_team_names', null);
  const [fallbackTeamNames, setFallbackTeamNames] = useState<string[]>(['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3']);
  const teamNames =
    (Array.isArray(syncedTeamNames) && syncedTeamNames.length === 3 ? syncedTeamNames : null) ||
    fallbackTeamNames;
  const [setupConfig, setSetupConfig] = useState<any>(() => {
    try {
      const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Load team names and setup configuration (aggiornato anche su modifiche live al setup, Electron file condiviso e IndexedDB)
  useEffect(() => {
    let cancelled = false;
    const applyParsed = (parsed: any) => {
      if (!parsed || cancelled) return;
      setSetupConfig(parsed);
      if (parsed?.punteggi?.nomiSquadre && Array.isArray(parsed.punteggi.nomiSquadre)) {
        setFallbackTeamNames([
          parsed.punteggi.nomiSquadre[0] || 'SQUADRA 1',
          parsed.punteggi.nomiSquadre[1] || 'SQUADRA 2',
          parsed.punteggi.nomiSquadre[2] || 'SQUADRA 3',
        ]);
      }
    };
    const loadSetup = async () => {
      const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
      if (saved) {
        try {
          applyParsed(JSON.parse(saved));
        } catch {}
      }
      const electronApi = (window as any).electron;
      if (electronApi?.readSetupFile) {
        try {
          const fromShared = await electronApi.readSetupFile();
          if (fromShared) {
            applyParsed(fromShared);
            return;
          }
        } catch {}
      }
      try {
        const { loadSetupStateDb } = await import('./lib/quizDb');
        const dbState = await loadSetupStateDb();
        if (dbState) applyParsed(dbState);
      } catch {}
    };
    void loadSetup();
    const handleStorage = (e: Event) => {
      const key =
        (e as StorageEvent).key ??
        (e as CustomEvent<{ key?: string }>).detail?.key;
      if (!key || key === 'imperio_quiz_setup_config_v1') {
        void loadSetup();
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('local-storage-update', handleStorage);
    const electronApi = (window as any).electron;
    let unsubscribeElectron: (() => void) | undefined;
    if (electronApi?.onStateUpdate) {
      unsubscribeElectron = electronApi.onStateUpdate((state: any) => {
        if (state?.setupStateUpdate) {
          applyParsed(state.setupStateUpdate);
        }
      });
    }
    return () => {
      cancelled = true;
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('local-storage-update', handleStorage);
      if (unsubscribeElectron) unsubscribeElectron();
    };
  }, []);

  // Background image (nuovo sfondo Naumachia con linea acqua rialzata alle quote degli omini, o upload personalizzato)
  const bgImage = useMemo(() => {
    const raw = gameData?.sfondo || setupConfig?.gioco5?.sfondoGenerale;
    if (!raw || raw === '/sfondo_finale_default.jpg' || raw === '/sfondo_finale_acqua.jpg') {
      return '/sfondo_finale_acqua_v2.jpg';
    }
    return raw;
  }, [gameData?.sfondo, setupConfig?.gioco5?.sfondoGenerale]);

  const totalQuestions = gameData?.numeroDomande || setupConfig?.gioco5?.numeroDomande || 15;
  const questionNumbers = useMemo(
    () => Array.from({ length: totalQuestions }, (_, i) => i + 1),
    [totalQuestions]
  );
  const domandeList: FinaleDomandaItem[] = useMemo(() => {
    if (Array.isArray(gameData?.domande) && gameData.domande.length > 0) {
      return gameData.domande;
    }
    if (Array.isArray(setupConfig?.gioco5?.domande)) {
      return setupConfig.gioco5.domande;
    }
    return [];
  }, [gameData?.domande, setupConfig?.gioco5?.domande]);
  const activeQuestionObj = useMemo(() => {
    if (activeQuestionNum === null) return null;
    return domandeList.find((d) => Number(d.numero) === activeQuestionNum) || null;
  }, [activeQuestionNum, domandeList]);

  // Transition timer for automatic turn progression after elimination animation
  const [isResolving, setIsResolving] = useState(false);
  const resolveTimerRef = useRef<NodeJS.Timeout | null>(null);
  // Sincronizzato fra finestre: una volta avviata la partita o cambiato turno/omini, non forzare mai il ritorno alla 3ª classificata
  const [turnStarted, setTurnStarted] = useSyncedState<boolean>('playstate_finale_turn_started', false);
  const prevRankingSigRef = useRef<string>('');
  const eliminatedMembersRef = useRef<Record<TeamId, number[]>>(eliminatedMembers);
  eliminatedMembersRef.current = eliminatedMembers;

  useEffect(() => {
    return () => {
      if (resolveTimerRef.current) {
        clearTimeout(resolveTimerRef.current);
      }
    };
  }, []);

  // Cleanup legacy dice keys or normalize if needed
  useEffect(() => {
    if (selectedDieFace && !(selectedDieFace in DICE_FACES_CONFIG)) {
      setSelectedDieFace(null);
    }
    if (dieTargetFace && !(dieTargetFace in DICE_FACES_CONFIG)) {
      setDieTargetFace(null);
    }
    if (diceRollState && !(diceRollState.face in DICE_FACES_CONFIG)) {
      setDiceRollState(null);
    }
  }, [selectedDieFace, dieTargetFace, diceRollState, setSelectedDieFace, setDieTargetFace, setDiceRollState]);

  // Check if any team has suffered eliminations
  const hasEliminatedMembers = useMemo(() => {
    return Object.values(eliminatedMembers).some((list) => list && list.length > 0);
  }, [eliminatedMembers]);

  // Track eliminated teams to trigger wipeout sound on transition
  const prevEliminatedMapRef = useRef<Record<TeamId, boolean>>({ 1: false, 2: false, 3: false });

  useEffect(() => {
    ([1, 2, 3] as TeamId[]).forEach((tId) => {
      const maxCount = startingMembers[tId] ?? 6;
      const elimCount = eliminatedMembers[tId]?.length ?? 0;
      const isEliminated = maxCount > 0 && elimCount >= maxCount;
      const wasEliminated = prevEliminatedMapRef.current[tId];

      if (isEliminated && !wasEliminated) {
        if (interactive) playSound('wipeout');
      }
      prevEliminatedMapRef.current[tId] = isEliminated;
    });
  }, [eliminatedMembers, startingMembers, interactive]);

  // Teams still alive (at least 1 omino remaining)
  const aliveTeams: TeamId[] = useMemo(() => {
    return ([1, 2, 3] as TeamId[]).filter((tId) => {
      const maxC = startingMembers[tId] ?? 6;
      const elimC = eliminatedMembers[tId]?.length ?? 0;
      return elimC < maxC;
    });
  }, [startingMembers, eliminatedMembers]);

  const isDuelMode = aliveTeams.length === 2;
  const isDiceDisabled = aliveTeams.length <= 2;
  const duelOpponent: TeamId | null =
    isDuelMode && aliveTeams.includes(activeTeam)
      ? (aliveTeams.find((t) => t !== activeTeam) ?? null)
      : null;

  // Quando resta un solo scontro diretto (<= 2 squadre vive), rimuove automaticamente lo stato del dado (solo relatore)
  useEffect(() => {
    if (isGamesMode || !interactive) return;
    if (
      isDiceDisabled &&
      !isResolving &&
      (selectedDieFace || dieTargetFace || diceRollState || targetTeam)
    ) {
      clearDiceState();
    }
  }, [isGamesMode, interactive, isDiceDisabled, isResolving, selectedDieFace, dieTargetFace, diceRollState, targetTeam, clearDiceState]);

  // Detect winning team (when game has started and exactly 1 team remains with omini)
  const winningTeamId: TeamId | null = useMemo(() => {
    if (!hasEliminatedMembers) return null;
    return aliveTeams.length === 1 ? aliveTeams[0] : null;
  }, [hasEliminatedMembers, aliveTeams]);

  const [dismissTrophy, setDismissTrophy] = useState(false);
  const [trophyAudioPlaying, setTrophyAudioPlaying] = useState(false);
  const prevWinnerRef = useRef<TeamId | null>(null);
  const trophyAudioRef = useRef<HTMLAudioElement | null>(null);
  const trophySynthCtxRef = useRef<AudioContext | null>(null);
  const trophyAudioObjectUrlRef = useRef<string | null>(null);
  const trophyAudioSessionIdRef = useRef<number>(0);
  const trophyPlayedRef = useRef<{ teamId: TeamId; audioUrl: string } | null>(null);

  const getGlobalTrophyAudios = useCallback((): Set<HTMLAudioElement> => {
    const win = window as unknown as { __imperioTrophyAudios?: Set<HTMLAudioElement> };
    if (!win.__imperioTrophyAudios) {
      win.__imperioTrophyAudios = new Set<HTMLAudioElement>();
    }
    return win.__imperioTrophyAudios;
  }, []);

  const stopAllTrophyAudioElements = useCallback(() => {
    const tracked = getGlobalTrophyAudios();
    if (trophyAudioRef.current) {
      tracked.add(trophyAudioRef.current);
    }
    tracked.forEach((audio) => {
      try {
        audio.pause();
        audio.currentTime = 0;
        audio.src = '';
      } catch {}
    });
    tracked.clear();
    trophyAudioRef.current = null;
  }, [getGlobalTrophyAudios]);

  const stopTrophyAudio = useCallback(() => {
    trophyAudioSessionIdRef.current += 1;
    stopAllTrophyAudioElements();
    if (trophySynthCtxRef.current) {
      try {
        void trophySynthCtxRef.current.close();
      } catch {}
      trophySynthCtxRef.current = null;
    }
    if (trophyAudioObjectUrlRef.current) {
      URL.revokeObjectURL(trophyAudioObjectUrlRef.current);
      trophyAudioObjectUrlRef.current = null;
    }
    setTrophyAudioPlaying(false);
  }, [stopAllTrophyAudioElements]);

  useEffect(() => {
    return () => {
      stopTrophyAudio();
      // Reset refs on unmount so React StrictMode remounts cleanly restart trophy audio
      prevWinnerRef.current = null;
      trophyPlayedRef.current = null;
    };
  }, [stopTrophyAudio]);

  const resolvedAudioCoppa = useMemo(() => {
    const raw = gameData?.audioCoppa || setupConfig?.gioco5?.audioCoppa || '';
    return typeof raw === 'string' ? raw.trim() : '';
  }, [gameData?.audioCoppa, setupConfig?.gioco5?.audioCoppa]);

  const playFallbackVictoryFanfare = useCallback((sessionId: number) => {
    if (trophyAudioSessionIdRef.current !== sessionId) return;
    if (trophySynthCtxRef.current) {
      try {
        void trophySynthCtxRef.current.close();
      } catch {}
      trophySynthCtxRef.current = null;
    }
    trophySynthCtxRef.current = playSound('victory');
  }, []);

  const playTrophyAudio = useCallback(
    (teamId: TeamId) => {
      if (!interactive || isGamesMode) return;
      stopTrophyAudio();
      const sessionId = ++trophyAudioSessionIdRef.current;
      trophyPlayedRef.current = { teamId, audioUrl: resolvedAudioCoppa };

      if (!resolvedAudioCoppa) {
        playFallbackVictoryFanfare(sessionId);
        return;
      }

      const playResolvedUrl = (src: string, allowKnownFallback: boolean) => {
        if (trophyAudioSessionIdRef.current !== sessionId) return;
        stopAllTrophyAudioElements();
        const audio = new Audio(src);
        getGlobalTrophyAudios().add(audio);
        trophyAudioRef.current = audio;
        const onPlay = () => {
          if (trophyAudioSessionIdRef.current === sessionId && trophyAudioRef.current === audio) {
            setTrophyAudioPlaying(true);
          }
        };
        const onStop = () => {
          if (trophyAudioSessionIdRef.current === sessionId && trophyAudioRef.current === audio) {
            setTrophyAudioPlaying(false);
          }
        };
        audio.addEventListener('play', onPlay);
        audio.addEventListener('pause', onStop);
        audio.addEventListener('ended', onStop);
        audio.play().catch((err) => {
          if (
            trophyAudioSessionIdRef.current !== sessionId ||
            trophyAudioRef.current !== audio ||
            (err && (err as { name?: string }).name === 'AbortError')
          ) {
            return;
          }
          console.warn('Errore riproduzione audio coppa:', err, src);
          if (allowKnownFallback) {
            const cleanBase = resolvedAudioCoppa.split('?')[0].split(/[/\\]/).pop() || '';
            const knownPath = cleanBase ? findKnownPublicAsset(cleanBase) : null;
            const knownUrl = knownPath ? assetUrl(knownPath) : '';
            if (knownUrl && knownUrl !== src) {
              playResolvedUrl(knownUrl, false);
              return;
            }
          }
          setTrophyAudioPlaying(false);
          playFallbackVictoryFanfare(sessionId);
        });
      };

      const resolved = assetUrl(resolvedAudioCoppa);
      if (resolved) {
        playResolvedUrl(resolved, true);
      } else if (resolvedAudioCoppa.startsWith('idb://')) {
        import('./lib/idbStore')
          .then(async ({ getLargeFile, dataURItoBlob }) => {
            const key = resolvedAudioCoppa.replace('idb://', '').split('?')[0];
            const stored = await getLargeFile(key);
            if (trophyAudioSessionIdRef.current !== sessionId) return;
            if (stored instanceof Blob) {
              const objUrl = URL.createObjectURL(stored);
              trophyAudioObjectUrlRef.current = objUrl;
              playResolvedUrl(objUrl, false);
            } else if (typeof stored === 'string' && stored.startsWith('data:')) {
              const objUrl = URL.createObjectURL(dataURItoBlob(stored));
              trophyAudioObjectUrlRef.current = objUrl;
              playResolvedUrl(objUrl, false);
            } else {
              playFallbackVictoryFanfare(sessionId);
            }
          })
          .catch(() => {
            playFallbackVictoryFanfare(sessionId);
          });
      } else {
        playFallbackVictoryFanfare(sessionId);
      }
    },
    [interactive, isGamesMode, resolvedAudioCoppa, stopTrophyAudio, stopAllTrophyAudioElements, getGlobalTrophyAudios, playFallbackVictoryFanfare]
  );

  // Play configured trophy audio (or fallback fanfare) when winner emerges
  useEffect(() => {
    if (winningTeamId) {
      if (prevWinnerRef.current !== winningTeamId) {
        setDismissTrophy(false);
      }
      if (interactive && !isGamesMode) {
        const lastPlayed = trophyPlayedRef.current;
        if (
          !lastPlayed ||
          lastPlayed.teamId !== winningTeamId ||
          (resolvedAudioCoppa && lastPlayed.audioUrl !== resolvedAudioCoppa)
        ) {
          playTrophyAudio(winningTeamId);
        }
      }
    } else if (prevWinnerRef.current !== null || trophyPlayedRef.current !== null) {
      trophyPlayedRef.current = null;
      stopTrophyAudio();
    }
    prevWinnerRef.current = winningTeamId;
  }, [winningTeamId, interactive, isGamesMode, resolvedAudioCoppa, playTrophyAudio, stopTrophyAudio]);

  // Synchronize active team with 3rd place team (fewest points) — SOLO dal Relatore e SOLO prima che la manche sia iniziata
  useEffect(() => {
    if (isGamesMode || !interactive) return;

    const currentSig = rankingOrder.join('-');
    const isFirstRun = prevRankingSigRef.current === '';
    const rankingChanged = !isFirstRun && prevRankingSigRef.current !== currentSig;
    prevRankingSigRef.current = currentSig;

    // 1. Se la classifica cambia prima che la partita sia iniziata, allinea alla nuova 3ª classificata
    if (rankingChanged && !hasEliminatedMembers && !turnStarted) {
      const startingTeam = rankingOrder[0];
      setActiveTeam(startingTeam);
      clearDiceState();
      return;
    }

    // 2. All'avvio iniziale (nessun omino toccato e nessun cambio turno ancora fatto), parti dalla 3ª classificata
    if (!hasEliminatedMembers && !turnStarted) {
      const startingTeam = rankingOrder[0];
      if (activeTeam !== startingTeam) {
        setActiveTeam(startingTeam);
      }
    }
  }, [isGamesMode, interactive, rankingOrder, activeTeam, setActiveTeam, hasEliminatedMembers, turnStarted, clearDiceState]);

  // Assicura che il turno iniziale venga sempre scritto in localStorage dal Relatore per la sincronizzazione con ClassificaGenerale
  const syncedInitialTurnRef = useRef(false);
  useEffect(() => {
    if (isGamesMode || !interactive) return;
    if (!syncedInitialTurnRef.current) {
      syncedInitialTurnRef.current = true;
      if (localStorage.getItem('playstate_finale_active_team') === null) {
        setActiveTeam(activeTeam);
      }
    }
  }, [isGamesMode, interactive, activeTeam, setActiveTeam]);

  // Function to get the next team in rotation (3rd place -> 2nd place -> 1st place -> 3rd place...)
  // Automatically prioritizes teams that still have members alive (reads live ref to avoid stale closures)
  const getNextTurnTeam = (currentTeam: TeamId, elimSnapshot: Record<TeamId, number[]> = eliminatedMembersRef.current): TeamId => {
    const currentIndex = rankingOrder.indexOf(currentTeam);
    const validIndex = currentIndex >= 0 ? currentIndex : 0;

    for (let step = 1; step <= rankingOrder.length; step++) {
      const candidate = rankingOrder[(validIndex + step) % rankingOrder.length];
      const maxCount = startingMembers[candidate] ?? 6;
      const eliminated = elimSnapshot[candidate]?.length ?? 0;
      if (eliminated < maxCount) {
        return candidate;
      }
    }

    return rankingOrder[(validIndex + 1) % rankingOrder.length];
  };

  // Dice roll handler
  const rollDice = () => {
    if (isDiceDisabled) return;
    const isActiveRoll = Boolean(
      rolling ||
      (diceRollState && Date.now() - diceRollState.startedAt >= 0 && Date.now() - diceRollState.startedAt < 1200)
    );
    if (isActiveRoll || isResolving) return;

    if (rollTimerRef.current) {
      clearTimeout(rollTimerRef.current);
      rollTimerRef.current = null;
    }

    const nextFace = pickWeightedDiceFace();
    const faceMeta = DICE_FACES_CONFIG[nextFace];
    const now = Date.now();
    const nextRollId = Math.max(now, (diceRollState?.rollId ?? 0) + 1);
    lastHandledRollIdRef.current = nextRollId;

    setTurnStarted(true);
    setRolling(true);
    setSelectedDieFace(null);
    setTargetTeam(null);
    setActiveQuestionNum(null);
    setShowQuestionOnScreen(false);
    setDiceRollState({ rollId: nextRollId, face: nextFace, startedAt: now });
    setDieTargetFace(nextFace);
    if (interactive) {
      playSound('roll');
    }

    // Compute target automatically according to user rules:
    // -> : squadra a destra
    // <- : squadra a sinistra
    // 2 (doppia freccia) : entrambe le altre squadre
    // 0 : nessun bersaglio (rispondere per salvarsi)
    const isTeamAlive = (tId: TeamId) => {
      const maxCount = startingMembers[tId] ?? 6;
      const elim = eliminatedMembersRef.current[tId]?.length ?? 0;
      return elim < maxCount;
    };

    const rightTeam = getNextTeam(activeTeam, 'right');
    const leftTeam = getNextTeam(activeTeam, 'left');

    let resolvedTarget: TeamId | 'both' | 'none' = 'none';
    if (faceMeta.type === 'right') {
      resolvedTarget = isTeamAlive(rightTeam) ? rightTeam : (isTeamAlive(leftTeam) ? leftTeam : rightTeam);
    } else if (faceMeta.type === 'left') {
      resolvedTarget = isTeamAlive(leftTeam) ? leftTeam : (isTeamAlive(rightTeam) ? rightTeam : leftTeam);
    } else if (faceMeta.type === 'double') {
      if (isTeamAlive(rightTeam) && isTeamAlive(leftTeam)) {
        resolvedTarget = 'both';
      } else if (isTeamAlive(rightTeam)) {
        resolvedTarget = rightTeam;
      } else if (isTeamAlive(leftTeam)) {
        resolvedTarget = leftTeam;
      } else {
        resolvedTarget = 'both';
      }
    } else {
      resolvedTarget = 'none';
    }

    rollTimerRef.current = setTimeout(() => {
      rollTimerRef.current = null;
      setSelectedDieFace(nextFace);
      setTargetTeam(resolvedTarget);
      setRolling(false);
      if (interactive) {
        playSound('land');
      }
    }, 1200);
  };

  // Re-roll using the Dado bonus
  const handleUseBonusRoll = () => {
    if (isResolving || isDiceDisabled) return;
    const activeTeamIdx = activeTeam - 1;
    toggleBonus(activeTeamIdx, 0);
    rollDice();
  };

  const hasDiceBonusAvailable = Boolean(bonuses[activeTeam - 1]?.[0]);

  // Eliminate one member from a team
  const eliminateMember = (teamId: TeamId) => {
    setTurnStarted(true);
    setEliminatedMembers((prev) => {
      const currentList = prev[teamId] || [];
      const maxCount = startingMembers[teamId];
      if (currentList.length >= maxCount) return prev;
      playSound('eliminate');
      const startCube = 7 - maxCount; // e.g. for maxCount=3: startCube=4; for maxCount=5: startCube=2; for maxCount=6: startCube=1
      const assignedCubes = [1, 2, 3, 4, 5, 6].filter((c) => c >= startCube);
      const remainingCubes = assignedCubes.filter((c) => !currentList.includes(c));
      const toEliminate = remainingCubes[0]; // Elimination strictly begins from lowest assigned up to 6
      if (toEliminate === undefined) return prev;
      const next = {
        ...prev,
        [teamId]: [...currentList, toEliminate],
      };
      eliminatedMembersRef.current = next;
      return next;
    });
  };

  // Restore one member
  const restoreMember = (teamId: TeamId) => {
    setTurnStarted(true);
    setEliminatedMembers((prev) => {
      const currentList = prev[teamId] || [];
      if (currentList.length === 0) return prev;
      const nextList = [...currentList];
      nextList.pop();
      const next = {
        ...prev,
        [teamId]: nextList,
      };
      eliminatedMembersRef.current = next;
      return next;
    });
  };

  // Toggle specific cube omino
  const toggleCubeOmino = (teamId: TeamId, cubeNum: number) => {
    setTurnStarted(true);
    setEliminatedMembers((prev) => {
      const currentList = prev[teamId] || [];
      const exists = currentList.includes(cubeNum);
      if (exists) {
        const next = {
          ...prev,
          [teamId]: currentList.filter((n) => n !== cubeNum),
        };
        eliminatedMembersRef.current = next;
        return next;
      } else {
        playSound('eliminate');
        const next = {
          ...prev,
          [teamId]: [...currentList, cubeNum],
        };
        eliminatedMembersRef.current = next;
        return next;
      }
    });
  };

  // Challenge outcome: Correct or Wrong
  const handleOutcome = (isCorrect: boolean) => {
    if (isResolving) return;
    const isDuelResolution = !selectedDieFace && isDuelMode && duelOpponent !== null;
    const faceMeta = selectedDieFace ? DICE_FACES_CONFIG[selectedDieFace] : null;
    if (!faceMeta && !isDuelResolution) return;

    setTurnStarted(true);
    setIsResolving(true);
    setShowQuestionOnScreen(false);

    if (isCorrect) {
      playSound('correct');
      if (isDuelResolution && duelOpponent !== null) {
        // Duello 1v1: nessuna faccia del dado, la risposta esatta elimina un omino dell'unica avversaria rimasta
        eliminateMember(duelOpponent);
      } else if (faceMeta && (faceMeta.type === 'zero' || targetTeam === 'none')) {
        // Se dovesse capitare lo 0 ovviamente non accade niente,
        // semplicemente la squadra che ha lanciato il dado risponde correttamente per salvarsi
        // e in caso di risposta corretta non elimina nessuno delle altre squadre.
      } else if (targetTeam === 'both') {
        // 2 doppia freccia <-> elimina il primo omino disponibile delle altre due squadre
        const rightTeam = getNextTeam(activeTeam, 'right');
        const leftTeam = getNextTeam(activeTeam, 'left');
        eliminateMember(rightTeam);
        setTimeout(() => {
          eliminateMember(leftTeam);
        }, 250);
      } else if (typeof targetTeam === 'number') {
        eliminateMember(targetTeam);
      } else if (faceMeta?.type === 'right') {
        eliminateMember(getNextTeam(activeTeam, 'right'));
      } else if (faceMeta?.type === 'left') {
        eliminateMember(getNextTeam(activeTeam, 'left'));
      }
    } else {
      // Risposta errata: la squadra di turno non si salva ed elimina un proprio omino
      playSound('wrong');
      eliminateMember(activeTeam);
    }

    // In automatico dopo che ha dato la risposta, una volta terminata l'animazione dell'eliminazione,
    // il turno deve passare alla squadra successiva nell'ordine: 3ª -> 2ª -> 1ª
    const animationDelay = faceMeta?.type === 'double' && isCorrect ? 2000 : 1600;

    resolveTimerRef.current = setTimeout(() => {
      const next = getNextTurnTeam(activeTeam, eliminatedMembersRef.current);
      setActiveTeam(next);
      clearDiceState();
      setActiveQuestionNum(null);
      setShowQuestionOnScreen(false);
      setIsResolving(false);
    }, animationDelay);
  };

  // Pass turn manually to next team in rotation
  const handleNextTurn = () => {
    if (resolveTimerRef.current) {
      clearTimeout(resolveTimerRef.current);
      resolveTimerRef.current = null;
    }
    setIsResolving(false);
    setTurnStarted(true);
    const next = getNextTurnTeam(activeTeam, eliminatedMembersRef.current);
    setActiveTeam(next);
    clearDiceState();
    setActiveQuestionNum(null);
    setShowQuestionOnScreen(false);
  };

  // Toggle question number used & select as active question
  const toggleQuestionNumber = (num: number) => {
    const alreadyEliminated = eliminatedQuestions.includes(num);
    if (alreadyEliminated) {
      setEliminatedQuestions((prev) => prev.filter((n) => n !== num));
      if (activeQuestionNum === num) {
        setActiveQuestionNum(null);
        setShowQuestionOnScreen(false);
      }
    } else {
      setEliminatedQuestions((prev) => [...prev, num].sort((a, b) => a - b));
      setActiveQuestionNum(num);
      setShowQuestionOnScreen(false);
    }
  };

  const isQuestionPickerPhase =
    !isResolving &&
    !winningTeamId &&
    activeQuestionNum === null &&
    (isDuelMode || (!rolling && selectedDieFace !== null));
  const canResolveOutcome =
    Boolean(selectedDieFace || (isDuelMode && duelOpponent !== null)) && !isResolving;

  // Pyramid layout matching omini.jpg
  const pyramidRows = [
    { cubes: [4, 6, 5] }, // Back row
    { cubes: [2, 3] },    // Middle row
    { cubes: [1] },       // Front row
  ];

  return (
    <div className="relative w-full h-full overflow-hidden text-white font-sans bg-black select-none">
      <style>{`
        @keyframes omino-splash-sink {
          0% {
            transform: translateY(0) scale(1) rotate(0deg);
            opacity: 1;
          }
          18% {
            transform: translateY(-10px) scale(1.08) rotate(14deg);
            opacity: 1;
          }
          42% {
            transform: translateY(18px) scale(0.85) rotate(-18deg);
            opacity: 0.92;
          }
          70% {
            transform: translateY(44px) scale(0.5) rotate(10deg);
            opacity: 0.55;
          }
          100% {
            transform: translateY(75px) scale(0.1) rotate(0deg);
            opacity: 0;
          }
        }
        @keyframes water-splash-burst {
          0% {
            transform: translateY(0) scale(0.3);
            opacity: 1;
          }
          50% {
            transform: translateY(-22px) scale(1.25);
            opacity: 0.95;
          }
          100% {
            transform: translateY(-36px) scale(1.5);
            opacity: 0;
          }
        }
        @keyframes splash-text-pop {
          0% {
            transform: translateY(0) scale(0.6) rotate(-8deg);
            opacity: 0;
          }
          30% {
            transform: translateY(-14px) scale(1.2) rotate(4deg);
            opacity: 1;
          }
          75% {
            transform: translateY(-26px) scale(1) rotate(-2deg);
            opacity: 0.85;
          }
          100% {
            transform: translateY(-38px) scale(0.8) rotate(0deg);
            opacity: 0;
          }
        }
        @keyframes float-bubble {
          0% {
            transform: translateY(0) scale(0.4);
            opacity: 0;
          }
          30% {
            opacity: 0.9;
          }
          100% {
            transform: translateY(-36px) scale(1.1);
            opacity: 0;
          }
        }
        @keyframes team-stamp-slam {
          0% {
            transform: scale(3.4) rotate(-26deg);
            opacity: 0;
            filter: blur(8px);
          }
          55% {
            transform: scale(0.9) rotate(-6deg);
            opacity: 1;
            filter: blur(0);
          }
          75% {
            transform: scale(1.08) rotate(-6deg);
          }
          100% {
            transform: scale(1) rotate(-6deg);
            opacity: 1;
          }
        }
        @keyframes team-shockwave {
          0% {
            transform: scale(0.2);
            opacity: 1;
            box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.9);
          }
          50% {
            opacity: 0.85;
          }
          100% {
            transform: scale(1.7);
            opacity: 0;
            box-shadow: 0 0 80px 20px rgba(239, 68, 68, 0);
          }
        }
        @keyframes hazard-pulse {
          0%, 100% {
            opacity: 0.22;
            background-position: 0 0;
          }
          50% {
            opacity: 0.45;
            background-position: 30px 30px;
          }
        }
        @keyframes skull-glitch {
          0%, 100% { transform: scale(1); filter: drop-shadow(0 0 8px rgba(239,68,68,0.8)); }
          25% { transform: scale(1.15) rotate(6deg); filter: drop-shadow(0 0 16px rgba(239,68,68,1)); }
          75% { transform: scale(0.95) rotate(-6deg); filter: drop-shadow(0 0 6px rgba(239,68,68,0.6)); }
        }
        @keyframes trophy-spin-grow {
          0% {
            transform: scale(0.05) rotate(-540deg);
            opacity: 0;
            filter: blur(14px);
          }
          65% {
            transform: scale(1.1) rotate(12deg);
            opacity: 1;
            filter: blur(0);
          }
          85% {
            transform: scale(0.96) rotate(-4deg);
          }
          100% {
            transform: scale(1) rotate(0deg);
            opacity: 1;
          }
        }
        @keyframes trophy-glow-pulse {
          0%, 100% {
            transform: translateY(0);
            filter: drop-shadow(0 0 35px rgba(250, 204, 21, 0.6)) drop-shadow(0 0 70px rgba(250, 204, 21, 0.3));
          }
          50% {
            transform: translateY(-10px);
            filter: drop-shadow(0 0 55px rgba(250, 204, 21, 0.9)) drop-shadow(0 0 95px rgba(250, 204, 21, 0.5));
          }
        }
        @keyframes sunburst-spin {
          0% {
            transform: rotate(0deg);
          }
          100% {
            transform: rotate(360deg);
          }
        }
        @keyframes victory-banner-slide {
          0% {
            transform: translateY(35px);
            opacity: 0;
          }
          100% {
            transform: translateY(0);
            opacity: 1;
          }
        }
        @keyframes custom-blink {
          0%, 100% {
            opacity: 1;
            filter: brightness(1.2) contrast(1.1);
            transform: scale(1.02);
          }
          50% {
            opacity: 0.58;
            filter: brightness(0.86) contrast(0.95);
            transform: scale(0.985);
          }
        }
        .animate-custom-blink {
          animation: custom-blink 1s infinite ease-in-out;
        }
      `}</style>

      {/* 100% UNTOUCHED, FULL-VIEW BACKGROUND (No black overlays or boxes!) */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat transition-all duration-700"
        style={{ backgroundImage: `url("${assetUrl(bgImage)}")` }}
      />

      {/* Main Interactive Stage Container */}
      <div className="relative z-10 w-full h-full flex flex-col justify-between p-3 sm:p-5">
        
        {/* Header: Titolo stile Spiegazione (Presentazione) oppure Barra Controlli Turno/Reset (Relatore) */}
        {isGamesMode ? (
          <header className="relative z-10 w-full flex flex-col items-center justify-center shrink-0 text-center pt-0.5 pointer-events-none">
            <h1
              className="text-3xl sm:text-4xl lg:text-[42px] font-black tracking-tight uppercase text-transparent bg-clip-text bg-gradient-to-r from-red-200 via-rose-200 to-amber-300 font-serif leading-tight"
              style={{ filter: 'drop-shadow(0 4px 18px rgba(0,0,0,0.92)) drop-shadow(0 0 24px rgba(239,68,68,0.45))' }}
            >
              {gameData?.title && gameData.title !== 'Finale Squadre'
                ? gameData.title
                : setupConfig?.gioco5?.titolo || 'TERMOPILI — SCONTRO FINALE'}
            </h1>
            <p className="text-[10px] sm:text-xs font-semibold tracking-[0.3em] uppercase text-amber-100/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] mt-0.5">
              {gameData?.subtitle && gameData.subtitle !== 'Box 5'
                ? gameData.subtitle
                : setupConfig?.gioco5?.sottotitolo || "ARENA D'ACQUA • SFIDA DIRETTA A ELIMINAZIONE"}
            </p>
          </header>
        ) : (
        <header className="flex items-center justify-between gap-4 shrink-0 bg-black/45 backdrop-blur-md px-5 py-2 rounded-2xl border border-white/15 shadow-xl max-w-5xl mx-auto w-full">
          <div className="flex items-center gap-2.5">
            <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-widest rounded bg-red-600/40 text-red-300 border border-red-500/50">
              BOX 5
            </span>
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-white drop-shadow-md">
              {gameData?.title || setupConfig?.gioco5?.titolo || 'Sfida Finale a Squadre'}
            </h1>
          </div>

          {/* Turn selector badges */}
          <div className="flex items-center gap-2">
            <span className="text-[10px] uppercase font-bold text-white/60 tracking-wider">
              Turno:
            </span>
            {rankingOrder.map((tId, rankIdx) => {
              const meta = TEAMS_CONFIG[tId];
              const isActive = activeTeam === tId;
              const isEliminated =
                (startingMembers[tId] ?? 6) > 0 &&
                (eliminatedMembers[tId]?.length ?? 0) >= (startingMembers[tId] ?? 6);
              const rankLabel = rankIdx === 0 ? '🥉 3ª' : rankIdx === 1 ? '🥈 2ª' : '🥇 1ª';
              return (
                <button
                  key={tId}
                  disabled={isEliminated}
                  onClick={() => {
                    if (resolveTimerRef.current) {
                      clearTimeout(resolveTimerRef.current);
                      resolveTimerRef.current = null;
                    }
                    setIsResolving(false);
                    setTurnStarted(true);
                    setActiveTeam(tId);
                    clearDiceState();
                    setActiveQuestionNum(null);
                    setShowQuestionOnScreen(false);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 ${
                    isEliminated
                      ? 'opacity-40 line-through cursor-not-allowed bg-red-950/40 text-red-300 border border-red-500/30'
                      : isActive
                      ? 'bg-white text-black scale-105 shadow-[0_0_20px_rgba(255,255,255,0.6)] ring-2 ring-cyan-400 cursor-pointer'
                      : 'bg-black/50 text-white/80 hover:bg-white/10 border border-white/15 cursor-pointer'
                  }`}
                  title={
                    isEliminated
                      ? `${teamNames[tId - 1]} è eliminata`
                      : `Imposta manualmente il turno a ${teamNames[tId - 1]} (${rankLabel})`
                  }
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: isEliminated ? '#ef4444' : meta.colorHex }}
                  />
                  <span className="text-[10px] font-bold opacity-80">{rankLabel}</span>
                  <span>{teamNames[tId - 1] || `S${tId}`}</span>
                  {isEliminated && <span className="text-[10px]">☠️</span>}
                </button>
              );
            })}
            {winningTeamId !== null && (
              <button
                type="button"
                onClick={() => {
                  setDismissTrophy(false);
                  if (!trophyAudioRef.current || trophyAudioRef.current.paused || trophyAudioRef.current.ended) {
                    playTrophyAudio(winningTeamId);
                  }
                }}
                className="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider text-yellow-300 bg-yellow-500/20 hover:bg-yellow-500/35 border border-yellow-400/50 transition-all cursor-pointer ml-1.5 shadow-sm flex items-center gap-1 animate-pulse"
                title="Riapri la schermata della coppa e avvia la musica di vittoria"
              >
                <span>🏆</span>
                <span>Coppa</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (resolveTimerRef.current) {
                  clearTimeout(resolveTimerRef.current);
                  resolveTimerRef.current = null;
                }
                setIsResolving(false);
                setTurnStarted(false);
                setDismissTrophy(false);
                const emptyElim: Record<TeamId, number[]> = { 1: [], 2: [], 3: [] };
                eliminatedMembersRef.current = emptyElim;
                setEliminatedMembers(emptyElim);
                setEliminatedQuestions([]);
                setActiveQuestionNum(null);
                setShowQuestionOnScreen(false);
                clearDiceState();
                setActiveTeam(rankingOrder[0]);
                setBookedTeam(null);
                localStorage.removeItem('playstate_finale_squadre_booked_team');
                sendSerialReset();
                window.dispatchEvent(new Event('storage'));
                window.dispatchEvent(new CustomEvent('local-storage-update', {
                  detail: { key: 'playstate_finale_squadre_booked_team', value: null }
                }));
              }}
              className="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider text-white/60 hover:text-white bg-white/10 hover:bg-white/20 border border-white/15 transition-all cursor-pointer ml-1.5 shadow-sm"
              title="Azzera lo stato degli omini, domande e dado per iniziare una nuova manche (inizia la 3ª classificata)"
            >
              🔄 Reset Omini
            </button>
          </div>
        </header>
        )}

        {/* Banner Prenotazione Bonus: Riquadro Imperiale in Presentazione (sopra l'acqua senza spostare gli omini) o Barra Controllo Relatore */}
        {bookedTeam !== null && (
          isGamesMode ? (
            <div className="absolute bottom-[202px] left-1/2 -translate-x-1/2 z-50 pointer-events-none w-full max-w-2xl px-4 animate-in fade-in slide-in-from-bottom-4 duration-300">
              <div
                className="relative px-8 py-4 rounded-2xl border-2 border-amber-300 flex items-center justify-center gap-5 backdrop-blur-xl overflow-hidden"
                style={{
                  background:
                    bookedTeam === 1
                      ? 'linear-gradient(135deg, rgba(127,29,29,0.95) 0%, rgba(41,20,10,0.96) 50%, rgba(120,53,15,0.95) 100%)'
                      : bookedTeam === 2
                      ? 'linear-gradient(135deg, rgba(30,58,138,0.95) 0%, rgba(15,23,42,0.96) 50%, rgba(120,53,15,0.95) 100%)'
                      : 'linear-gradient(135deg, rgba(6,78,59,0.95) 0%, rgba(15,30,22,0.96) 50%, rgba(120,53,15,0.95) 100%)',
                  boxShadow:
                    '0 0 45px rgba(251,191,36,0.75), 0 18px 45px rgba(0,0,0,0.85), inset 0 1px 12px rgba(253,224,71,0.45)',
                }}
              >
                <div className="absolute inset-1 rounded-xl border border-amber-200/35 pointer-events-none" />
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-amber-700 border-2 border-amber-100 flex items-center justify-center shadow-[0_0_20px_rgba(251,191,36,0.85)] shrink-0 animate-pulse">
                  <span className="text-2xl">🛡️</span>
                </div>
                <div className="flex flex-col items-center text-center">
                  <span className="text-xs font-black uppercase tracking-[0.35em] text-amber-300 drop-shadow">
                    GIOCA IL BONUS
                  </span>
                  <span className="font-black text-2xl sm:text-3xl uppercase tracking-widest text-white drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)] font-serif">
                    {teamNames[bookedTeam - 1] || `SQUADRA ${bookedTeam}`}
                  </span>
                </div>
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-amber-700 border-2 border-amber-100 flex items-center justify-center shadow-[0_0_20px_rgba(251,191,36,0.85)] shrink-0 animate-pulse">
                  <span className="text-2xl">⚔️</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-3xl mx-auto my-2 px-4 animate-in fade-in slide-in-from-top-3 duration-300 z-50">
              <div
                className={`px-6 py-3.5 rounded-2xl border-2 shadow-[0_12px_45px_rgba(0,0,0,0.85)] flex items-center justify-between gap-4 backdrop-blur-xl ${
                  bookedTeam === 1
                    ? 'bg-red-950/95 border-red-500 text-red-100 shadow-[0_0_35px_rgba(239,68,68,0.7)]'
                    : bookedTeam === 2
                    ? 'bg-blue-950/95 border-blue-500 text-blue-100 shadow-[0_0_35px_rgba(59,130,246,0.7)]'
                    : 'bg-emerald-950/95 border-emerald-500 text-emerald-100 shadow-[0_0_35px_rgba(16,185,129,0.7)]'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <span className="text-3xl animate-bounce">🛡️</span>
                  <div className="flex flex-col">
                    <span className="text-[10px] font-black uppercase tracking-widest text-amber-300 font-mono">
                      GIOCA IL BONUS
                    </span>
                    <span className="font-black text-lg sm:text-xl uppercase tracking-wider text-white drop-shadow">
                      {teamNames[bookedTeam - 1] || `SQUADRA ${bookedTeam}`}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBookedTeam(null);
                    localStorage.removeItem('playstate_finale_squadre_booked_team');
                    sendSerialReset();
                    window.dispatchEvent(new Event('storage'));
                    window.dispatchEvent(new CustomEvent('local-storage-update', {
                      detail: { key: 'playstate_finale_squadre_booked_team', value: null }
                    }));
                  }}
                  className="px-4 py-2 text-xs font-black uppercase rounded-xl bg-white/20 hover:bg-white/30 text-white border border-white/30 shadow transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-1.5 shrink-0"
                  title="Sblocca prenotazione (Esc)"
                >
                  <span>✕</span> Sblocca
                </button>
              </div>
            </div>
          )
        )}

        {/* ============================================================ */}
        {/* THE 3 TEAMS: Dimensioni equilibrate, centrati e ben distanziati dal titolo */}
        {/* ============================================================ */}
        <div className="flex-1 grid grid-cols-3 gap-5 lg:gap-9 mt-4 mb-2 max-w-[1620px] mx-auto w-full min-h-0 items-center">
          {([1, 2, 3] as TeamId[]).map((teamId) => {
            const meta = TEAMS_CONFIG[teamId];
            const isActive = activeTeam === teamId;
            const isBooked = bookedTeam === teamId;
            const teamMembersCount = startingMembers[teamId];
            const teamEliminatedList = eliminatedMembers[teamId] || [];
            const remainingCount = Math.max(0, teamMembersCount - teamEliminatedList.length);
            const isEliminated = teamMembersCount > 0 && remainingCount === 0;
            const isWinner = aliveTeams.length === 1 && aliveTeams[0] === teamId;
            const hasDiceTarget = Boolean(selectedDieFace && !rolling && targetTeam !== null);
            const isDuelTarget = isDuelMode && !hasDiceTarget && duelOpponent === teamId && !isEliminated && !isWinner;
            const isTarget =
              isDuelTarget ||
              (hasDiceTarget &&
                !isEliminated &&
                (targetTeam === 'both'
                  ? activeTeam !== teamId
                  : targetTeam !== 'none' && targetTeam === teamId));
            const isSalvezzaActive = hasDiceTarget && targetTeam === 'none' && isActive && !isEliminated;
            const isDimmedByDice =
              hasDiceTarget && !isEliminated && !isTarget && !isActive && !isBooked;

            const teamBonuses = bonuses[teamId - 1] || [false, false, false, false];

            return (
              <div
                key={teamId}
                className={`relative flex flex-col justify-center h-[92%] max-h-[715px] max-w-[495px] w-full mx-auto my-auto transition-all duration-500 rounded-3xl px-2.5 sm:px-3 pt-5 pb-2 ${
                  isEliminated
                    ? 'grayscale-[0.85] opacity-60 hover:opacity-90 ring-1 ring-red-500/40 bg-red-950/20 shadow-[0_0_30px_rgba(239,68,68,0.2)]'
                    : isWinner
                    ? 'ring-2 ring-yellow-400/80 bg-yellow-500/5 shadow-[0_0_35px_rgba(234,179,8,0.25)]'
                    : isBooked
                    ? 'ring-4 ring-amber-400 bg-amber-500/15 shadow-[0_0_55px_rgba(245,158,11,0.9)] z-30'
                    : isTarget
                    ? 'ring-4 ring-red-500 bg-red-950/35 shadow-[0_0_70px_rgba(239,68,68,0.85),inset_0_0_40px_rgba(239,68,68,0.3)] z-20'
                    : isSalvezzaActive
                    ? 'ring-4 ring-emerald-400 bg-emerald-950/25 shadow-[0_0_55px_rgba(16,185,129,0.75)] z-20'
                    : isDimmedByDice
                    ? 'opacity-40 scale-[0.97] grayscale-[0.35]'
                    : isActive
                    ? 'ring-4 ring-amber-300 bg-amber-500/10 shadow-[0_0_65px_rgba(251,191,36,0.8),inset_0_0_36px_rgba(251,191,36,0.22)] z-20'
                    : ''
                }`}
                style={{
                  background: isTarget
                    ? 'radial-gradient(ellipse at 50% 50%, rgba(239, 68, 68, 0.42) 0%, rgba(185, 28, 28, 0.16) 52%, transparent 78%)'
                    : isActive && !isEliminated
                    ? `radial-gradient(ellipse at 50% 45%, rgba(251, 191, 36, 0.28) 0%, transparent 70%), ${meta.spotlightGlow}`
                    : undefined,
                }}
              >
                {/* Cornice pulsante e badge prominente quando la squadra è scelta dal dado, è di turno o ha prenotato */}
                {!isEliminated && !isWinner && isBooked && (
                  <>
                    <div className="absolute inset-0 rounded-3xl border-2 border-amber-300 animate-pulse pointer-events-none z-30" />
                    <div className="absolute top-1.5 left-1/2 -translate-x-1/2 z-40 pointer-events-none">
                      <div className="px-4 py-1.5 rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500 border-2 border-white text-black font-black text-xs sm:text-sm uppercase tracking-widest shadow-[0_0_30px_rgba(251,191,36,0.95)] flex items-center gap-2 whitespace-nowrap animate-bounce">
                        <span>🛡️</span>
                        <span>GIOCA IL BONUS</span>
                      </div>
                    </div>
                  </>
                )}
                {!isBooked && isTarget && (
                  <>
                    <div className="absolute inset-0 rounded-3xl border-2 border-red-400/90 animate-pulse pointer-events-none z-30" />
                    <div className="absolute top-1.5 left-1/2 -translate-x-1/2 z-40 pointer-events-none">
                      <div className="px-4 py-1.5 rounded-full bg-gradient-to-r from-red-600 via-rose-500 to-red-600 border-2 border-red-200 text-white font-black text-xs sm:text-sm uppercase tracking-widest shadow-[0_0_30px_rgba(239,68,68,0.95)] flex items-center gap-2 whitespace-nowrap animate-bounce">
                        <span>🎯</span>
                        <span>{isDuelTarget ? 'BERSAGLIO • DUELLO' : 'BERSAGLIO DEL DADO'}</span>
                      </div>
                    </div>
                  </>
                )}
                {isSalvezzaActive && !isBooked && (
                  <>
                    <div className="absolute inset-0 rounded-3xl border-2 border-emerald-400/90 animate-pulse pointer-events-none z-30" />
                    <div className="absolute top-1.5 left-1/2 -translate-x-1/2 z-40 pointer-events-none">
                      <div className="px-4 py-1.5 rounded-full bg-gradient-to-r from-emerald-600 via-teal-500 to-emerald-600 border-2 border-emerald-200 text-white font-black text-xs sm:text-sm uppercase tracking-widest shadow-[0_0_28px_rgba(16,185,129,0.9)] flex items-center gap-2 whitespace-nowrap animate-pulse">
                        <span>🛡️</span>
                        <span>TURNO • SALVEZZA</span>
                      </div>
                    </div>
                  </>
                )}
                {!isEliminated && !isWinner && !isTarget && !isSalvezzaActive && !isBooked && isActive && (
                  <>
                    <div className="absolute inset-0 rounded-3xl border-2 border-amber-300/95 animate-pulse pointer-events-none z-30" />
                    <div className="absolute top-1.5 left-1/2 -translate-x-1/2 z-40 pointer-events-none">
                      <div className="px-4 py-1.5 rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500 border-2 border-white text-black font-black text-xs sm:text-sm uppercase tracking-widest shadow-[0_0_30px_rgba(251,191,36,0.95)] flex items-center gap-2 whitespace-nowrap animate-pulse">
                        <span>{isDuelMode ? '⚔️' : '🎲'}</span>
                        <span>È IL SUO TURNO</span>
                      </div>
                    </div>
                  </>
                )}
                {/* Sezione superiore: Stendardi / Scudi Bonus Romani */}
                <div className="flex flex-col items-center">
                  <div className="grid grid-cols-4 gap-1.5 sm:gap-2 w-full justify-items-center">
                    {BONUS_CONFIGS.map((bConfig, bIdx) => (
                      <GenericBonusMonitor
                        key={bConfig.key}
                        label={bConfig.label}
                        sublabel={bConfig.sublabel}
                        type={bConfig.type}
                        active={Boolean(teamBonuses[bIdx])}
                        teamColor={meta.colorHex}
                        onToggle={() => toggleBonus(teamId - 1, bIdx)}
                      />
                    ))}
                  </div>

                  {/* Sleek Floating Team Banner (Relatore) o Solo Nome Centrato (Giocatori) */}
                  {isGamesMode ? (
                    <div
                      className={`mt-3 w-full h-[46px] flex flex-col items-center justify-center select-none pointer-events-none transition-all duration-300 ${
                        isBooked || (isActive && !isTarget && !isEliminated && !isWinner) || isSalvezzaActive
                          ? 'animate-custom-blink'
                          : ''
                      }`}
                    >
                      <div className="flex items-center justify-center gap-2.5 max-w-full px-2">
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/60"
                          style={{
                            backgroundColor: isEliminated ? '#ef4444' : meta.colorHex,
                            boxShadow: isEliminated
                              ? '0 0 14px #ef4444'
                              : `0 0 16px ${meta.colorNeon}, 0 0 6px #ffffff`,
                          }}
                        />
                        <h2
                          className={`text-2xl sm:text-[28px] leading-tight font-black tracking-[0.14em] uppercase truncate max-w-[360px] ${
                            isEliminated
                              ? 'text-red-300/80 line-through decoration-red-500 decoration-2'
                              : isWinner
                              ? 'text-yellow-300'
                              : isTarget
                              ? 'text-red-100'
                              : isSalvezzaActive
                              ? 'text-emerald-200'
                              : isActive || isBooked
                              ? 'text-amber-200'
                              : 'text-white'
                          }`}
                          style={{
                            textShadow: isEliminated
                              ? '0 3px 8px rgba(0,0,0,0.95), 0 0 16px rgba(239,68,68,0.75)'
                              : isWinner
                              ? '0 3px 10px rgba(0,0,0,0.98), 0 0 22px rgba(250,204,21,0.95)'
                              : isTarget
                              ? '0 3px 10px rgba(0,0,0,0.98), 0 0 22px rgba(239,68,68,0.95)'
                              : isSalvezzaActive
                              ? '0 3px 10px rgba(0,0,0,0.98), 0 0 22px rgba(16,185,129,0.95)'
                              : isActive || isBooked
                              ? `0 3px 10px rgba(0,0,0,0.98), 0 0 22px rgba(251,191,36,0.95), 0 0 10px ${meta.colorNeon}`
                              : `0 3px 10px rgba(0,0,0,0.98), 0 1px 3px rgba(0,0,0,1), 0 0 18px ${meta.colorGlow}`,
                          }}
                        >
                          {teamNames[teamId - 1] || meta.defaultName}
                        </h2>
                      </div>
                      <div
                        className="mt-1 h-[3px] w-40 rounded-full transition-all duration-300"
                        style={{
                          background: isEliminated
                            ? 'linear-gradient(90deg, transparent 0%, #ef4444 50%, transparent 100%)'
                            : isTarget
                            ? 'linear-gradient(90deg, transparent 0%, #ef4444 50%, transparent 100%)'
                            : isActive || isBooked || isWinner
                            ? `linear-gradient(90deg, transparent 0%, #fde047 25%, ${meta.colorHex} 50%, #fde047 75%, transparent 100%)`
                            : `linear-gradient(90deg, transparent 0%, ${meta.colorHex} 50%, transparent 100%)`,
                          boxShadow: isTarget
                            ? '0 0 12px rgba(239,68,68,0.95)'
                            : isActive || isBooked
                            ? '0 0 14px rgba(251,191,36,0.95)'
                            : `0 0 10px ${meta.colorGlow}`,
                        }}
                      />
                    </div>
                  ) : (
                  <div
                    className={`mt-3 flex items-center justify-between w-full px-2.5 py-1.5 backdrop-blur-md rounded-xl border shadow-lg transition-all ${
                      isEliminated
                        ? 'bg-red-950/70 border-red-500/50 shadow-[0_0_20px_rgba(239,68,68,0.4)]'
                        : isWinner
                        ? 'bg-yellow-950/60 border-yellow-400/70 shadow-[0_0_25px_rgba(234,179,8,0.4)]'
                        : isBooked
                        ? 'animate-custom-blink bg-amber-950/85 border-amber-300 ring-4 ring-amber-400/70 shadow-[0_0_40px_rgba(251,191,36,0.9)]'
                        : isTarget
                        ? 'bg-red-950/90 border-2 border-red-400 shadow-[0_0_32px_rgba(239,68,68,0.85)]'
                        : isSalvezzaActive
                        ? 'animate-custom-blink bg-emerald-950/85 border-emerald-300 ring-4 ring-emerald-400/60 shadow-[0_0_35px_rgba(16,185,129,0.85)]'
                        : isActive
                        ? 'animate-custom-blink bg-amber-950/80 border-amber-300 ring-4 ring-amber-400/70 shadow-[0_0_40px_rgba(251,191,36,0.9)]'
                        : 'bg-black/45 border-white/15'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3 h-3 rounded-full shadow-[0_0_10px]"
                        style={{
                          backgroundColor: isEliminated ? '#ef4444' : meta.colorHex,
                          boxShadow: isEliminated ? '0 0 10px #ef4444' : `0 0 10px ${meta.colorNeon}`,
                        }}
                      />
                      <h2
                        className={`text-base sm:text-lg font-black tracking-wider uppercase drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] truncate max-w-[120px] sm:max-w-[170px] ${
                          isEliminated
                            ? 'text-red-300 line-through decoration-red-500/80 decoration-2'
                            : 'text-white'
                        }`}
                      >
                        {teamNames[teamId - 1] || meta.defaultName}
                      </h2>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isEliminated ? (
                        <span
                          className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded-full bg-red-600 text-white border border-red-400/60 shadow-[0_0_14px_rgba(239,68,68,0.8)] flex items-center gap-1 animate-pulse"
                          title="Tutti gli omini sono stati eliminati!"
                        >
                          <span>☠️</span>
                          <span>ELIMINATA</span>
                        </span>
                      ) : isWinner ? (
                        <span
                          className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded-full bg-amber-500 text-black border border-yellow-300 shadow-[0_0_15px_rgba(234,179,8,0.9)] flex items-center gap-1 font-black animate-bounce"
                          title="Squadra vincitrice della sfida finale!"
                        >
                          <span>👑</span>
                          <span>VITTORIA!</span>
                        </span>
                      ) : (
                        <>
                          {isBooked && (
                            <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-widest rounded-full bg-amber-400 text-black animate-bounce shadow-[0_0_12px_rgba(251,191,36,0.95)]">
                              ⚡ JOLLY
                            </span>
                          )}
                          {teamId === rankingOrder[0] ? (
                            <span
                              className="px-1.5 py-0.5 text-[9px] font-black rounded bg-amber-600/40 text-amber-200 border border-amber-500/50 shadow-sm"
                              title="3ª classificata: inizia per prima con 3 omini"
                            >
                              🥉 3ª (Inizia)
                            </span>
                          ) : teamId === rankingOrder[1] ? (
                            <span
                              className="px-1.5 py-0.5 text-[9px] font-black rounded bg-slate-400/30 text-slate-200 border border-slate-300/40 shadow-sm cursor-help"
                              title={`2ª classificata: distacco dalla 1ª di ${rankingStats.gapSecondFromFirst.toLocaleString('it-IT')} pt ➔ ${startingMembers[teamId]} omini (<3.000: 6, 3.000-15.000: 5, >15.000: 4)`}
                            >
                              🥈 2ª
                            </span>
                          ) : (
                            <span
                              className="px-1.5 py-0.5 text-[9px] font-black rounded bg-yellow-500/30 text-yellow-100 border border-yellow-400/50 shadow-sm"
                              title="1ª classificata: 6 omini"
                            >
                              🥇 1ª
                            </span>
                          )}
                          {isActive && (
                            <span className="px-3 py-1 text-xs font-black uppercase tracking-widest rounded-full bg-amber-300 text-black border border-white animate-pulse shadow-[0_0_16px_rgba(251,191,36,0.95)]">
                              🎲 TURNO
                            </span>
                          )}
                          {isTarget && !isActive && (
                            <span className="px-3 py-1 text-xs font-black uppercase tracking-widest rounded-full bg-red-600 text-white border border-red-200 animate-pulse shadow-[0_0_18px_rgba(239,68,68,0.95)]">
                              🎯 BERSAGLIO
                            </span>
                          )}
                        </>
                      )}

                      {!isEliminated && !isWinner && (
                        <button
                          type="button"
                          onClick={() => {
                            const newBooked = isBooked ? null : teamId;
                            setBookedTeam(newBooked);
                            if (newBooked) {
                              localStorage.setItem('playstate_finale_squadre_booked_team', newBooked.toString());
                            } else {
                              localStorage.removeItem('playstate_finale_squadre_booked_team');
                              sendSerialReset();
                            }
                            window.dispatchEvent(new Event('storage'));
                            window.dispatchEvent(new CustomEvent('local-storage-update', {
                              detail: { key: 'playstate_finale_squadre_booked_team', value: newBooked ? newBooked.toString() : null }
                            }));
                          }}
                          className={`px-1.5 py-0.5 text-[9px] font-black rounded border uppercase tracking-wider transition-all cursor-pointer ${
                            isBooked
                              ? 'bg-amber-400 text-black border-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.9)] animate-bounce'
                              : 'bg-white/10 hover:bg-amber-400/20 text-white/80 hover:text-amber-200 border-white/20'
                          }`}
                          title={`Prenota Jolly per ${teamNames[teamId - 1] || `Squadra ${teamId}`} (Tasto ${teamId})`}
                        >
                          ⚡ Jolly
                        </button>
                      )}

                      <span
                        className={`text-xs font-black px-2 py-0.5 rounded-lg border ${
                          isEliminated
                            ? 'bg-red-950/80 text-red-300 border-red-500/60 shadow-[0_0_8px_rgba(239,68,68,0.4)]'
                            : 'bg-white/15 text-white/95 border-white/20'
                        }`}
                      >
                        {remainingCount}/{teamMembersCount}
                      </span>
                      {/* Discrete +/- buttons */}
                      <button
                        type="button"
                        onClick={() => eliminateMember(teamId)}
                        disabled={remainingCount <= 0}
                        className="w-5 h-5 rounded bg-red-600/40 hover:bg-red-600/70 text-red-200 font-black text-xs flex items-center justify-center border border-red-500/40 disabled:opacity-20 cursor-pointer"
                        title="Elimina 1 omino"
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => restoreMember(teamId)}
                        disabled={teamEliminatedList.length <= 0}
                        className="w-5 h-5 rounded bg-emerald-600/40 hover:bg-emerald-600/70 text-emerald-200 font-black text-xs flex items-center justify-center border border-emerald-500/40 disabled:opacity-20 cursor-pointer"
                        title="Ripristina 1 omino"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  )}
                </div>

                {/* Center: 3D Cubes & Omini (Centered in the vertical space, floating freely over the landscape) */}
                <div className="flex flex-col items-center justify-center flex-1 my-auto py-2 relative">
                  {/* Complete Team Elimination Dramatic Overlay */}
                  {isEliminated && (
                    <div className="absolute inset-0 z-40 pointer-events-none flex flex-col items-center justify-center overflow-hidden rounded-3xl">
                      {/* Hazard animated diagonal stripes */}
                      <div
                        className="absolute inset-0 opacity-25"
                        style={{
                          backgroundImage:
                            'repeating-linear-gradient(45deg, rgba(239, 68, 68, 0.45) 0, rgba(239, 68, 68, 0.45) 15px, transparent 15px, transparent 30px)',
                          animation: 'hazard-pulse 3s infinite linear',
                        }}
                      />

                      {/* Expanding shockwave ring on wipeout */}
                      <div
                        className="absolute w-52 h-52 rounded-full border-4 border-red-500/80 pointer-events-none"
                        style={{
                          animation: 'team-shockwave 1.4s ease-out forwards',
                        }}
                      />

                      {/* Cyber red laser cross */}
                      <div className="absolute w-full h-[2px] bg-red-500/40 blur-xs rotate-12" />
                      <div className="absolute w-full h-[2px] bg-red-500/40 blur-xs -rotate-12" />

                      {/* Massive Dramatic "ELIMINATA" Stamp Badge */}
                      <div
                        className="relative flex flex-col items-center gap-1.5 px-6 py-3.5 rounded-2xl bg-black/92 border-3 border-red-500 shadow-[0_0_45px_rgba(239,68,68,0.9)] backdrop-blur-xl"
                        style={{
                          animation: 'team-stamp-slam 0.65s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards',
                        }}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className="text-3xl"
                            style={{ animation: 'skull-glitch 2s infinite ease-in-out' }}
                          >
                            ☠️
                          </span>
                          <div className="flex flex-col items-center">
                            <span className="text-2xl sm:text-3xl font-black uppercase tracking-widest text-red-500 drop-shadow-[0_0_15px_rgba(239,68,68,0.95)]">
                              ELIMINATA
                            </span>
                            <span className="text-[10px] font-black uppercase tracking-wider text-red-300/95 bg-red-950/90 px-2.5 py-0.5 rounded border border-red-500/40 -mt-0.5 text-center">
                              Tutta la squadra {meta.colorName} è affondata
                            </span>
                          </div>
                          <span
                            className="text-3xl"
                            style={{ animation: 'skull-glitch 2s infinite ease-in-out' }}
                          >
                            ☠️
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Victory Celebration Overlay for Sole Survivor */}
                  {isWinner && (
                    <div className="absolute inset-0 z-40 pointer-events-none flex flex-col items-center justify-center overflow-hidden rounded-3xl">
                      <div
                        className="relative flex flex-col items-center gap-1 px-6 py-3 rounded-2xl bg-black/85 border-2 border-yellow-400 shadow-[0_0_35px_rgba(234,179,8,0.85)] backdrop-blur-xl animate-bounce"
                      >
                        <span className="text-3xl">👑</span>
                        <span className="text-xl sm:text-2xl font-black uppercase tracking-widest text-yellow-300 drop-shadow-[0_0_12px_rgba(234,179,8,0.95)]">
                          VINCITRICE!
                        </span>
                        <span className="text-[9px] font-bold uppercase tracking-wider text-yellow-100 bg-yellow-900/70 px-2 py-0.5 rounded border border-yellow-400/50">
                          ULTIMA SQUADRA IN GIOCO
                        </span>
                      </div>
                    </div>
                  )}
                  {pyramidRows.map((row, rowIdx) => {
                    const zIndexClass = rowIdx === 0 ? 'z-10' : rowIdx === 1 ? 'z-20 -mt-6' : 'z-30 -mt-6';
                    return (
                      <div
                        key={rowIdx}
                        className={`flex justify-center items-end gap-2 sm:gap-3.5 ${zIndexClass}`}
                      >
                        {row.cubes.map((cubeNum) => {
                          const isAssigned = cubeNum > (6 - teamMembersCount);
                          const hasOmino = isAssigned && !teamEliminatedList.includes(cubeNum);

                          return (
                            <PedestalCube
                              key={cubeNum}
                              number={cubeNum}
                              color={meta.colorHex}
                              neonColor={meta.colorNeon}
                              hasOmino={hasOmino}
                              isAssigned={isAssigned}
                              onToggle={() => {
                                if (isAssigned) {
                                  toggleCubeOmino(teamId, cubeNum);
                                }
                              }}
                            />
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* ============================================================ */}
        {/* FLOATING DOCK: Dado + Domande (Presentazione) oppure Completo (Relatore) */}
        {/* ============================================================ */}
        {isGamesMode ? (
          <footer
            className={`bg-black/75 backdrop-blur-2xl border-2 rounded-3xl px-7 py-4 shadow-[0_25px_70px_rgba(0,0,0,0.85)] shrink-0 w-fit mx-auto flex items-center justify-center gap-7 transition-all duration-500 ${
              isQuestionPickerPhase
                ? 'border-amber-400/90 shadow-[0_0_45px_rgba(245,158,11,0.35)]'
                : 'border-amber-300/35'
            }`}
          >
            {/* Left: 3D Dice (nascosto automaticamente quando una squadra è eliminata / duello 1v1) */}
            {!isDiceDisabled && (
              <div
                className={`flex flex-col items-center justify-center pr-6 border-r border-white/15 transition-all duration-500 ${
                  isQuestionPickerPhase ? 'scale-90 opacity-85' : 'scale-100 opacity-100'
                }`}
              >
                <ProminentDice3D
                  rolling={rolling}
                  isResolving={isResolving}
                  targetFace={diceRollState?.face ?? dieTargetFace}
                  rollId={diceRollState?.rollId ?? 0}
                  onRoll={rollDice}
                  canRollBonus={false}
                  onUseBonusRoll={handleUseBonusRoll}
                  hidePrompt
                />
                {selectedDieFace && DICE_FACES_CONFIG[selectedDieFace] && !rolling && (
                  <span className="mt-1.5 px-2.5 py-0.5 rounded-full bg-cyan-500/25 border border-cyan-400/60 text-cyan-200 text-[10px] font-black uppercase tracking-wider">
                    🎲 {DICE_FACES_CONFIG[selectedDieFace].labelShort} ➔
                  </span>
                )}
              </div>
            )}

            {/* Right: Matrice Domande cliccabile (senza tasto Reset) */}
            <div
              className={`flex flex-col justify-center min-w-[270px] rounded-2xl transition-all duration-500 ${
                isQuestionPickerPhase
                  ? 'bg-amber-500/10 ring-2 ring-amber-400/80 p-2.5 shadow-[0_0_25px_rgba(245,158,11,0.25)]'
                  : !isDiceDisabled && !selectedDieFace && !activeQuestionNum
                  ? 'opacity-80'
                  : 'opacity-100'
              }`}
            >
              <div className="flex items-center justify-center mb-2">
                {isQuestionPickerPhase ? (
                  <span className="text-xs uppercase font-black tracking-widest text-amber-300 animate-pulse text-center">
                    {isDuelMode
                      ? `⚔️ Scegli la domanda • ${teamNames[activeTeam - 1]}`
                      : `📜 Scegli la domanda • ${teamNames[activeTeam - 1]}`}
                  </span>
                ) : (
                  <span className="text-xs uppercase font-black tracking-widest text-amber-200/90">
                    {isDuelMode ? '⚔️ Duello • ' : ''}Domande ({questionNumbers.length - eliminatedQuestions.length} rimaste)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {questionNumbers.map((qNum) => {
                  const isActiveQuestion = activeQuestionNum === qNum;
                  const isEliminated = eliminatedQuestions.includes(qNum) && !isActiveQuestion;
                  return (
                    <button
                      key={qNum}
                      type="button"
                      onClick={() => toggleQuestionNumber(qNum)}
                      className={`h-8 rounded-lg font-black text-xs transition-all cursor-pointer flex items-center justify-center ${
                        isActiveQuestion
                          ? 'bg-amber-400 text-black border-2 border-white shadow-[0_0_18px_rgba(251,191,36,0.9)] scale-105'
                          : isEliminated
                          ? 'bg-black/60 text-white/25 border border-white/10 line-through'
                          : isQuestionPickerPhase
                          ? 'bg-amber-500/25 hover:bg-amber-400 hover:text-black text-amber-100 border border-amber-400/70 hover:scale-105 shadow-sm'
                          : 'bg-cyan-500/25 hover:bg-cyan-500/45 text-cyan-100 border border-cyan-400/40 hover:scale-105 shadow-sm'
                      }`}
                    >
                      {qNum}
                    </button>
                  );
                })}
              </div>
            </div>
          </footer>
        ) : (
        <footer
          className={`bg-black/75 backdrop-blur-2xl border-2 border-white/25 rounded-3xl p-4 sm:p-5 shadow-[0_25px_70px_rgba(0,0,0,0.85)] shrink-0 max-w-6xl mx-auto w-full grid grid-cols-1 gap-4 items-center ${
            isDiceDisabled ? 'md:grid-cols-[1fr_290px]' : 'md:grid-cols-[230px_1fr_290px]'
          }`}
        >
          {/* Left: Prominent 3D Dice Console (nascosto in duello 1v1 / <= 2 squadre vive) */}
          {!isDiceDisabled && (
            <div className="flex justify-center md:justify-start border-b md:border-b-0 md:border-r border-white/15 pb-3 md:pb-0 md:pr-4">
              <ProminentDice3D
                rolling={rolling}
                isResolving={isResolving}
                targetFace={diceRollState?.face ?? dieTargetFace}
                rollId={diceRollState?.rollId ?? 0}
                onRoll={rollDice}
                canRollBonus={hasDiceBonusAvailable}
                onUseBonusRoll={handleUseBonusRoll}
              />
            </div>
          )}

          {/* Center: Target Announcement, Active Question Preview & Resolution Actions */}
          <div className="flex flex-col items-center justify-center gap-2.5 px-2 min-w-0">
            {/* Target Banner (Enlarged and high-contrast) */}
            <div className="w-full bg-black/60 border border-cyan-400/50 rounded-2xl px-4 py-2 text-center flex flex-wrap items-center justify-center gap-2.5 shadow-inner">
              {selectedDieFace && DICE_FACES_CONFIG[selectedDieFace] ? (
                (() => {
                  const meta = DICE_FACES_CONFIG[selectedDieFace];
                  return (
                    <>
                      <span className="px-3 py-1 rounded-lg bg-cyan-500/30 text-cyan-200 font-black text-sm uppercase tracking-wider border border-cyan-400/50 shadow-[0_0_15px_rgba(0,229,255,0.25)] flex items-center gap-2">
                        <span>🎲 Dado:</span>
                        <span className="text-base text-white">{meta.labelShort}</span>
                      </span>
                      <span className="text-white/50 text-base">➔</span>
                      {meta.type === 'zero' ? (
                        <span className="px-3 py-1 rounded-lg bg-emerald-500/30 text-emerald-200 font-black text-sm uppercase tracking-wider border border-emerald-400/50 shadow-[0_0_15px_rgba(16,185,129,0.25)] flex items-center gap-1.5">
                          <span>🛡️ Salvezza:</span>
                          <span>Nessun bersaglio (Rispondi esatto per salvarti)</span>
                        </span>
                      ) : (
                        <span className="px-3 py-1 rounded-lg bg-red-500/30 text-red-200 font-black text-sm uppercase tracking-wider border border-red-400/50 shadow-[0_0_15px_rgba(239,68,68,0.25)] animate-pulse flex items-center gap-1.5">
                          <span>🎯 Bersaglio:</span>
                          <span>
                            {targetTeam === 'both'
                              ? 'Entrambe le altre squadre (1 omino a testa)'
                              : typeof targetTeam === 'number'
                              ? `${teamNames[targetTeam - 1]} (1 omino)`
                              : 'Nessuno'}
                          </span>
                        </span>
                      )}

                      {isQuestionPickerPhase && (
                        <span className="px-3 py-1 rounded-lg bg-amber-500/25 text-amber-200 font-black text-xs uppercase tracking-wider border border-amber-400/70 animate-pulse">
                          📜 Scegli il numero di domanda →
                        </span>
                      )}

                      {/* Transizione automatica in corso dopo l'animazione */}
                      {isResolving && (
                        <span className="px-3 py-1 rounded-lg bg-amber-500/30 text-amber-200 font-black text-xs uppercase tracking-wider border border-amber-400/50 shadow-[0_0_15px_rgba(245,158,11,0.3)] animate-pulse flex items-center gap-1.5">
                          <span>⏳</span>
                          <span>Eliminazione... passaggio turno</span>
                        </span>
                      )}
                    </>
                  );
                })()
              ) : isDuelMode && duelOpponent !== null ? (
                <>
                  <span className="px-3 py-1 rounded-lg bg-amber-500/25 text-amber-200 font-black text-sm uppercase tracking-wider border border-amber-400/50 flex items-center gap-1.5">
                    <span>⚔️</span>
                    <span>Duello Finale</span>
                  </span>
                  <span className="text-white/50 text-base">➔</span>
                  <span className="px-3 py-1 rounded-lg bg-red-500/30 text-red-200 font-black text-sm uppercase tracking-wider border border-red-400/50 shadow-[0_0_15px_rgba(239,68,68,0.25)] flex items-center gap-1.5">
                    <span>🎯 Bersaglio:</span>
                    <span>{teamNames[duelOpponent - 1]} (1 omino)</span>
                  </span>
                  {isQuestionPickerPhase && (
                    <span className="px-3 py-1 rounded-lg bg-amber-500/25 text-amber-200 font-black text-xs uppercase tracking-wider border border-amber-400/70 animate-pulse">
                      📜 Scegli il numero di domanda →
                    </span>
                  )}
                  {isResolving && (
                    <span className="px-3 py-1 rounded-lg bg-amber-500/30 text-amber-200 font-black text-xs uppercase tracking-wider border border-amber-400/50 animate-pulse flex items-center gap-1.5">
                      <span>⏳</span>
                      <span>Eliminazione... passaggio turno</span>
                    </span>
                  )}
                </>
              ) : isDuelMode ? (
                <div className="text-sm font-semibold text-amber-200/90">
                  ⚔️ Duello Finale — seleziona una delle due squadre rimaste in alto per continuare.
                </div>
              ) : winningTeamId !== null ? (
                <div className="text-sm font-black text-yellow-300 uppercase tracking-wider">
                  🏆 {teamNames[winningTeamId - 1]} ha vinto la sfida finale!
                </div>
              ) : (
                <div className="text-sm font-semibold text-white/70 italic">
                  Lancia il dado per determinare il bersaglio della sfida!
                </div>
              )}
            </div>

            {/* Anteprima compatta della domanda selezionata (con risposta SOLO per il relatore e toggle a video) */}
            {activeQuestionNum !== null && (() => {
              const tempoRaw = (activeQuestionObj?.tempo || '').toLowerCase();
              const tempoBadgeClass =
                tempoRaw === 'passato'
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                  : tempoRaw === 'futuro'
                  ? 'bg-violet-500/20 text-violet-200 border-violet-400/50'
                  : 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50';
              const hasQuestionText = Boolean(activeQuestionObj?.testo?.trim());
              return (
                <div className="w-full bg-slate-950/85 border border-amber-400/50 rounded-xl px-3 py-2 text-left shadow-inner flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="px-2 py-0.5 rounded bg-amber-400 text-black font-black text-[10px] uppercase tracking-wider shrink-0">
                        Domanda #{activeQuestionNum}
                      </span>
                      {tempoRaw && (
                        <span className={`px-2 py-0.5 rounded border text-[9px] font-black uppercase tracking-wider shrink-0 ${tempoBadgeClass}`}>
                          {tempoRaw}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={!hasQuestionText}
                        onClick={() => setShowQuestionOnScreen((prev) => !prev)}
                        className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all cursor-pointer active:scale-95 disabled:opacity-40 disabled:pointer-events-none ${
                          showQuestionOnScreen
                            ? 'bg-amber-400 hover:bg-amber-300 text-black border-white shadow-[0_0_12px_rgba(251,191,36,0.6)] animate-pulse'
                            : 'bg-cyan-600/30 hover:bg-cyan-500/50 text-cyan-100 border-cyan-400/50'
                        }`}
                        title={
                          hasQuestionText
                            ? 'Mostra o nascondi il testo della domanda sullo schermo pubblico (la risposta resta nascosta)'
                            : 'Testo della domanda non configurato nel setup'
                        }
                      >
                        {showQuestionOnScreen ? '📺 In onda (Nascondi)' : '📺 Mostra a video'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveQuestionNum(null);
                          setShowQuestionOnScreen(false);
                        }}
                        className="w-5 h-5 rounded bg-white/10 hover:bg-white/20 text-white/70 hover:text-white text-[10px] font-black flex items-center justify-center cursor-pointer transition-colors"
                        title="Chiudi anteprima (clicca il numero nella griglia per ripristinarlo)"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div className="max-h-[72px] overflow-y-auto pr-1 space-y-0.5">
                    {hasQuestionText ? (
                      <p className="text-[11px] leading-snug text-white/95 font-medium">
                        {activeQuestionObj!.testo}
                      </p>
                    ) : (
                      <p className="text-[11px] italic text-white/45">
                        Testo non configurato nel setup per la domanda #{activeQuestionNum}.
                      </p>
                    )}
                    {activeQuestionObj?.risposta?.trim() && (
                      <p className="text-[11px] leading-snug text-emerald-300 font-bold">
                        ✓ Risposta: {activeQuestionObj.risposta}
                      </p>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Prominent Outcome Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => handleOutcome(true)}
                disabled={!canResolveOutcome}
                className="px-6 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/35 hover:scale-105 active:scale-95 disabled:opacity-30 disabled:pointer-events-none transition-all flex items-center gap-2 cursor-pointer border border-emerald-400/50"
              >
                <span className="text-sm">✅</span>
                <span>Risposta Esatta</span>
              </button>

              <button
                type="button"
                onClick={() => handleOutcome(false)}
                disabled={!canResolveOutcome}
                className="px-6 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/35 hover:scale-105 active:scale-95 disabled:opacity-30 disabled:pointer-events-none transition-all flex items-center gap-2 cursor-pointer border border-rose-400/50"
              >
                <span className="text-sm">❌</span>
                <span>Risposta Errata</span>
              </button>

              <button
                type="button"
                onClick={handleNextTurn}
                className="px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-wider bg-white/10 hover:bg-white/20 text-white border border-white/25 hover:scale-105 active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
                title="Passa subito il turno alla squadra successiva nell'ordine di classifica"
              >
                <span>Passa Turno</span>
                <span>➜</span>
              </button>
            </div>
          </div>

          {/* Right: Question Matrix (Prominent and highlighted during question-picker phase) */}
          <div
            className={`border-t md:border-t-0 md:border-l pt-3 md:pt-0 flex flex-col justify-center transition-all duration-300 ${
              isQuestionPickerPhase
                ? 'border-amber-400/80 md:pl-3 bg-amber-500/10 rounded-2xl p-2.5 ring-2 ring-amber-400/70 shadow-[0_0_24px_rgba(245,158,11,0.25)]'
                : 'border-white/15 md:pl-4'
            }`}
          >
            <div className="flex items-center justify-between mb-2 gap-1.5">
              <span
                className={`text-xs uppercase font-black tracking-wider ${
                  isQuestionPickerPhase ? 'text-amber-300 animate-pulse' : 'text-white/80'
                }`}
              >
                {isQuestionPickerPhase
                  ? `📜 Scegli (${questionNumbers.length - eliminatedQuestions.length})`
                  : `Domande (${questionNumbers.length - eliminatedQuestions.length} rimaste)`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setEliminatedQuestions([]);
                  setActiveQuestionNum(null);
                  setShowQuestionOnScreen(false);
                }}
                className="text-[10px] uppercase font-bold text-white/60 hover:text-white bg-white/10 px-2 py-0.5 rounded border border-white/15 transition-colors cursor-pointer shrink-0"
              >
                Reset
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {questionNumbers.map((qNum) => {
                const isActiveQuestion = activeQuestionNum === qNum;
                const isEliminated = eliminatedQuestions.includes(qNum) && !isActiveQuestion;
                return (
                  <button
                    key={qNum}
                    type="button"
                    onClick={() => toggleQuestionNumber(qNum)}
                    className={`h-8 rounded-lg font-black text-xs transition-all cursor-pointer flex items-center justify-center ${
                      isActiveQuestion
                        ? 'bg-amber-400 text-black border-2 border-white shadow-[0_0_16px_rgba(251,191,36,0.85)] scale-105'
                        : isEliminated
                        ? 'bg-black/60 text-white/25 border border-white/10 line-through'
                        : isQuestionPickerPhase
                        ? 'bg-amber-500/25 hover:bg-amber-400 hover:text-black text-amber-100 border border-amber-400/70 hover:scale-105 shadow-sm'
                        : 'bg-cyan-500/25 hover:bg-cyan-500/45 text-cyan-100 border border-cyan-400/40 hover:scale-105 shadow-sm'
                    }`}
                    title={
                      isActiveQuestion
                        ? `Domanda #${qNum} attiva (clicca per deselezionare e ripristinare)`
                        : isEliminated
                        ? `Domanda #${qNum} già usata (clicca per ripristinare)`
                        : `Seleziona domanda #${qNum}`
                    }
                  >
                    {qNum}
                  </button>
                );
              })}
            </div>
          </div>
        </footer>
        )}

        {/* Overlay domanda attiva a video (SOLO schermo pubblico, opzionale, MAI la risposta) */}
        {isGamesMode && showQuestionOnScreen && activeQuestionNum !== null && !(winningTeamId !== null && !dismissTrophy) && activeQuestionObj?.testo?.trim() && (() => {
          const tempoRaw = (activeQuestionObj.tempo || '').toLowerCase();
          const tempoLabel =
            tempoRaw === 'passato' ? 'PASSATO' : tempoRaw === 'futuro' ? 'FUTURO' : tempoRaw === 'presente' ? 'PRESENTE' : '';
          const tempoBadgeClass =
            tempoRaw === 'passato'
              ? 'bg-amber-500/20 text-amber-200 border-amber-400/60'
              : tempoRaw === 'futuro'
              ? 'bg-violet-500/20 text-violet-200 border-violet-400/60'
              : 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60';
          const activeMeta = TEAMS_CONFIG[activeTeam];
          return (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/50 backdrop-blur-sm px-10 pb-28 pointer-events-none animate-in fade-in zoom-in-95 duration-300">
              <div className="relative max-w-4xl w-full rounded-3xl border-2 border-amber-400/75 bg-gradient-to-b from-slate-950/95 via-[#0f1320]/95 to-black/95 px-10 py-8 shadow-[0_30px_90px_rgba(0,0,0,0.9),0_0_60px_rgba(245,158,11,0.28)]">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-amber-400/25">
                  <div className="flex items-center gap-2.5">
                    <span className="px-4 py-1 rounded-full bg-amber-400 text-black font-black text-sm uppercase tracking-widest shadow">
                      Domanda #{activeQuestionNum}
                    </span>
                    {tempoLabel && (
                      <span className={`px-3.5 py-1 rounded-full border font-black text-xs uppercase tracking-widest ${tempoBadgeClass}`}>
                        {tempoLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/10 border border-white/20">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: activeMeta.colorHex }}
                    />
                    <span className="text-xs font-black uppercase tracking-widest text-white">
                      {teamNames[activeTeam - 1] || activeMeta.defaultName}
                    </span>
                  </div>
                </div>
                <p className="text-center font-bold text-white leading-snug tracking-tight text-[clamp(22px,2.2vw,36px)] drop-shadow-[0_2px_10px_rgba(0,0,0,0.7)]">
                  {activeQuestionObj.testo}
                </p>
              </div>
            </div>
          );
        })()}

        {/* Grand Victory Trophy Modal Overlay */}
        {winningTeamId !== null && !dismissTrophy && (() => {
          const winningMeta = TEAMS_CONFIG[winningTeamId];
          const winningName = teamNames[winningTeamId - 1] || winningMeta.defaultName;

          return (
            <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md transition-all duration-700 select-none">
              {/* Sunburst glowing background rotating */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden">
                <div
                  className="w-[1100px] h-[1100px] rounded-full opacity-40"
                  style={{
                    background: `radial-gradient(circle, ${winningMeta.colorHex}45 0%, ${winningMeta.colorHex}15 45%, transparent 70%)`,
                  }}
                />
                <div
                  className="absolute w-[1800px] h-[1800px] rounded-full pointer-events-none"
                  style={{
                    background:
                      'conic-gradient(from 0deg, transparent 0deg, rgba(255,215,0,0.3) 15deg, transparent 30deg, rgba(255,215,0,0.3) 45deg, transparent 60deg, rgba(255,215,0,0.3) 75deg, transparent 90deg, rgba(255,215,0,0.3) 105deg, transparent 120deg, rgba(255,215,0,0.3) 135deg, transparent 150deg, rgba(255,215,0,0.3) 165deg, transparent 180deg, rgba(255,215,0,0.3) 195deg, transparent 210deg, rgba(255,215,0,0.3) 225deg, transparent 240deg, rgba(255,215,0,0.3) 255deg, transparent 270deg, rgba(255,215,0,0.3) 285deg, transparent 300deg, rgba(255,215,0,0.3) 315deg, transparent 330deg, rgba(255,215,0,0.3) 345deg, transparent 360deg)',
                    animation: 'sunburst-spin 25s infinite linear',
                    maskImage: 'radial-gradient(circle, rgba(0,0,0,1) 0%, rgba(0,0,0,0.85) 30%, rgba(0,0,0,0.3) 52%, rgba(0,0,0,0) 68%)',
                    WebkitMaskImage: 'radial-gradient(circle, rgba(0,0,0,1) 0%, rgba(0,0,0,0.85) 30%, rgba(0,0,0,0.3) 52%, rgba(0,0,0,0) 68%)',
                  }}
                />
              </div>

              {/* Trophy Container: Spins and scales up from small in center */}
              <div
                className="relative flex flex-col items-center justify-center z-10 max-w-2xl px-6"
                style={{
                  animation: 'trophy-spin-grow 1.6s cubic-bezier(0.16, 1, 0.3, 1) forwards',
                }}
              >
                {/* Top celebratory header */}
                <div
                  className="flex flex-col items-center mb-1 text-center"
                  style={{ animation: 'victory-banner-slide 0.8s ease-out 0.9s both' }}
                >
                  <span className="text-xs sm:text-sm font-black tracking-[0.3em] uppercase text-yellow-300 drop-shadow-[0_0_12px_rgba(250,204,21,0.8)] bg-black/60 px-5 py-1.5 rounded-full border border-yellow-400/40">
                    🏆 SQUADRA VINCITRICE 🏆
                  </span>
                </div>

                {/* 3D Golden Trophy */}
                <div
                  className="relative flex flex-col items-center justify-center my-1"
                  style={{ animation: 'trophy-glow-pulse 3s infinite ease-in-out 1.6s' }}
                >
                  {/* Trophy image */}
                  <img
                    src={assetUrl('/Icone/finale/trofeo_vittoria.png')}
                    alt="Coppa della Vittoria"
                    className="w-[340px] sm:w-[420px] md:w-[460px] h-auto object-contain pointer-events-none drop-shadow-[0_15px_35px_rgba(0,0,0,0.8)]"
                  />
                </div>

                {/* Big Team Name and Color Announcement Below */}
                <div
                  className="flex flex-col items-center mt-2 text-center"
                  style={{ animation: 'victory-banner-slide 0.8s ease-out 1.1s both' }}
                >
                  <h2
                    className="text-3xl sm:text-4xl md:text-5xl font-black uppercase tracking-widest drop-shadow-[0_4px_12px_rgba(0,0,0,0.9)]"
                    style={{
                      color: winningMeta.colorHex,
                      textShadow: `0 0 25px ${winningMeta.colorNeon}, 0 0 40px ${winningMeta.colorHex}`,
                    }}
                  >
                    {winningName}
                  </h2>
                  <span className="text-xs sm:text-sm font-bold uppercase tracking-[0.25em] text-white/80 mt-1.5">
                    HA TRIONFATO NELLA SFIDA FINALE!
                  </span>
                </div>

                {/* Discrete controls to replay/stop trophy music or minimize trophy overlay (solo Relatore) */}
                {!isGamesMode && (
                  <div className="mt-6 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        if (trophyAudioPlaying) {
                          stopTrophyAudio();
                        } else {
                          playTrophyAudio(winningTeamId);
                        }
                      }}
                      className={`px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider border transition-all cursor-pointer shadow-lg hover:scale-105 ${
                        trophyAudioPlaying
                          ? 'bg-red-500/25 hover:bg-red-500/35 text-red-100 border-red-400/40'
                          : 'bg-amber-500/25 hover:bg-amber-500/35 text-amber-100 border-amber-400/40'
                      }`}
                      title={trophyAudioPlaying ? 'Ferma la musica della coppa' : 'Riproduci la musica della coppa'}
                    >
                      {trophyAudioPlaying ? '⏸ Ferma Musica' : '🎵 Riproduci Musica'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDismissTrophy(true)}
                      className="px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-white/10 hover:bg-white/20 text-white border border-white/20 transition-all cursor-pointer shadow-lg hover:scale-105"
                      title="Chiudi per vedere il tabellone completo"
                    >
                      Chiudi / Mostra Tabellone ✕
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
