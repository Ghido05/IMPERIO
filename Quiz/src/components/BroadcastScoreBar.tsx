import React, { useEffect, useRef, useState } from 'react';
import { assetUrl } from '../lib/assetUrl';
import { formatScoreNumber } from '../lib/formatUtils';
import {
  BROADCAST_BONUS_META,
  SCOREBOARD_BAR_BG_PATH,
  type BroadcastTeamVisual,
} from '../lib/broadcastLayout';

export interface BroadcastTeamStatus {
  isHighlighted: boolean;
  highlightLabel?: string;
  isWinner: boolean;
  isExcluded: boolean;
}

interface BroadcastScoreBarProps {
  scores: number[];
  bonuses: boolean[][];
  teams: BroadcastTeamVisual[];
  teamStatuses: BroadcastTeamStatus[];
  customBonusIcons?: string[];
  compact?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

interface AnimatedTeamScoreProps {
  score: number;
  compact: boolean;
  onAnimatingChange: (isAnimating: boolean, delta: number | null) => void;
}

const AnimatedTeamScore: React.FC<AnimatedTeamScoreProps> = ({
  score,
  compact,
  onAnimatingChange,
}) => {
  const [displayScore, setDisplayScore] = useState<number>(score);
  const [deltaBadge, setDeltaBadge] = useState<{ value: number; key: number } | null>(null);
  const [isPulsing, setIsPulsing] = useState(false);

  const prevScoreRef = useRef<number>(score);
  const displayScoreRef = useRef<number>(score);
  displayScoreRef.current = displayScore;

  const animFrameRef = useRef<number | null>(null);
  const badgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onAnimChangeRef = useRef(onAnimatingChange);
  onAnimChangeRef.current = onAnimatingChange;

  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (badgeTimerRef.current) clearTimeout(badgeTimerRef.current);
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const prev = prevScoreRef.current;
    if (score === prev) return;
    prevScoreRef.current = score;

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }

    const delta = score - prev;

    // Reset completo a 0: aggiornamento immediato senza conteggio
    if (score === 0 && prev > 0) {
      setDisplayScore(0);
      setIsPulsing(false);
      setDeltaBadge(null);
      onAnimChangeRef.current(false, null);
      return;
    }

    // Mostra badge delta (+1.000 / -500) con zero layout shift
    setDeltaBadge({ value: delta, key: Date.now() });
    if (badgeTimerRef.current) clearTimeout(badgeTimerRef.current);
    badgeTimerRef.current = setTimeout(() => {
      setDeltaBadge(null);
      badgeTimerRef.current = null;
    }, 3200);

    const isIncreasing = delta > 0;
    if (isIncreasing) {
      setIsPulsing(true);
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = setTimeout(() => {
        setIsPulsing(false);
        pulseTimerRef.current = null;
      }, 1700);
    }

    onAnimChangeRef.current(isIncreasing, delta);

    const startVal = displayScoreRef.current;
    const duration = isIncreasing ? 1150 : 700;
    let startTs: number | null = null;

    const tick = (ts: number) => {
      if (startTs === null) startTs = ts;
      const progress = Math.min(1, (ts - startTs) / duration);
      // Curva cubica ease-out fluida (stessa di ClassificaGenerale)
      const ease = 1 - Math.pow(1 - progress, 3);
      const nextVal = Math.round(startVal + (score - startVal) * ease);
      setDisplayScore(nextVal);

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(tick);
      } else {
        setDisplayScore(score);
        animFrameRef.current = null;
        onAnimChangeRef.current(false, null);
      }
    };

    animFrameRef.current = requestAnimationFrame(tick);
  }, [score]);

  return (
    <div className="relative flex items-baseline justify-end shrink-0">
      {/* Badge Delta (+1.000 / -500) posizionato in absolute per zero layout shift */}
      {deltaBadge && (
        <span
          key={deltaBadge.key}
          className={`pointer-events-none absolute -top-4 right-0 z-30 px-2 py-0.5 rounded-md text-xs font-black tracking-wide tabular-nums border shadow-lg broadcast-delta-pop ${
            deltaBadge.value > 0
              ? 'bg-emerald-500/95 text-white border-emerald-200/70 shadow-emerald-500/30'
              : 'bg-rose-600/95 text-white border-rose-200/70 shadow-rose-600/30'
          }`}
        >
          {deltaBadge.value > 0
            ? `+${formatScoreNumber(deltaBadge.value)}`
            : `-${formatScoreNumber(Math.abs(deltaBadge.value))}`}
        </span>
      )}

      <span
        className={`font-black tabular-nums tracking-tight leading-none transition-transform duration-200 ${
          compact ? 'text-[38px]' : 'text-[46px]'
        } ${
          isPulsing
            ? 'text-amber-200 drop-shadow-[0_0_18px_rgba(251,191,36,0.9)] scale-[1.04]'
            : 'text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)] scale-100'
        }`}
      >
        {formatScoreNumber(displayScore)}
      </span>
      <span
        className={`ml-1.5 font-extrabold uppercase tracking-wider text-amber-300/80 ${
          compact ? 'text-sm' : 'text-base'
        }`}
      >
        PT
      </span>
    </div>
  );
};

const BroadcastScoreBar: React.FC<BroadcastScoreBarProps> = ({
  scores,
  bonuses,
  teams,
  teamStatuses,
  customBonusIcons,
  compact = false,
  className = '',
  style,
}) => {
  const [animatingTeams, setAnimatingTeams] = useState<Record<number, boolean>>({});
  const [sweepCounter, setSweepCounter] = useState(0);
  const [recentBonusFlash, setRecentBonusFlash] = useState<Record<string, number>>({});
  const prevBonusesRef = useRef<boolean[][]>(bonuses.map((row) => [...row]));

  // Rileva acquisizione bonus live per effetto pop/bagliore mirato
  useEffect(() => {
    const prev = prevBonusesRef.current;
    const newlyAcquired: string[] = [];

    for (let t = 0; t < 3; t++) {
      for (let b = 0; b < 4; b++) {
        const wasOwned = Boolean(prev[t]?.[b]);
        const isOwned = Boolean(bonuses[t]?.[b]);
        if (!wasOwned && isOwned) {
          newlyAcquired.push(`${t}_${b}`);
        }
      }
    }

    prevBonusesRef.current = bonuses.map((row) => [...row]);

    if (newlyAcquired.length > 0) {
      const now = Date.now();
      setRecentBonusFlash((curr) => {
        const next = { ...curr };
        newlyAcquired.forEach((k) => {
          next[k] = now;
        });
        return next;
      });
      setSweepCounter((c) => c + 1);

      const timer = setTimeout(() => {
        setRecentBonusFlash((curr) => {
          const next = { ...curr };
          newlyAcquired.forEach((k) => {
            if (next[k] === now) delete next[k];
          });
          return next;
        });
      }, 1900);
      return () => clearTimeout(timer);
    }
  }, [bonuses]);

  const handleTeamAnimChange = (idx: number, isAnimating: boolean, delta: number | null) => {
    setAnimatingTeams((prev) => {
      if (Boolean(prev[idx]) === isAnimating) return prev;
      return { ...prev, [idx]: isAnimating };
    });
    if (isAnimating && delta && delta > 0) {
      setSweepCounter((c) => c + 1);
    }
  };

  // Calcola posizioni in classifica per mostrare la corona/badge 1° se punteggi > 0
  const maxScore = Math.max(...scores, 0);

  return (
    <div
      className={`overflow-hidden select-none font-sans ${className}`}
      style={{ position: 'relative', ...style }}
    >
      <style>{`
        @keyframes broadcastGoldSweep {
          0% { transform: translateX(-110%) skewX(-18deg); opacity: 0; }
          30% { opacity: 0.55; }
          100% { transform: translateX(190%) skewX(-18deg); opacity: 0; }
        }
        .broadcast-gold-sweep {
          animation: broadcastGoldSweep 1.6s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        @keyframes broadcastDeltaPop {
          0% { opacity: 0; transform: translateY(8px) scale(0.85); }
          14% { opacity: 1; transform: translateY(0) scale(1.04); }
          24% { opacity: 1; transform: translateY(0) scale(1); }
          82% { opacity: 1; transform: translateY(0) scale(1); }
          100% { opacity: 0; transform: translateY(-6px) scale(0.96); }
        }
        .broadcast-delta-pop {
          animation: broadcastDeltaPop 3.1s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        @keyframes broadcastBonusAcquire {
          0% { transform: scale(0.72); filter: brightness(1.8); }
          45% { transform: scale(1.16); filter: brightness(1.35); }
          100% { transform: scale(1); filter: brightness(1); }
        }
        .broadcast-bonus-acquire {
          animation: broadcastBonusAcquire 0.65s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        @keyframes broadcastTurnPulse {
          0%, 100% { box-shadow: 0 0 22px rgba(251, 191, 36, 0.45), inset 0 0 18px rgba(251, 191, 36, 0.16); }
          50% { box-shadow: 0 0 34px rgba(251, 191, 36, 0.78), inset 0 0 26px rgba(251, 191, 36, 0.28); }
        }
        .broadcast-turn-pulse {
          animation: broadcastTurnPulse 1.2s ease-in-out infinite;
        }
      `}</style>

      {/* Sfondo Imperiale dedicato (derivato da sfondo_generale_torneo.jpg) */}
      <div
        className="absolute inset-0 bg-cover pointer-events-none"
        style={{
          backgroundImage: `url("${assetUrl(SCOREBOARD_BAR_BG_PATH)}")`,
          backgroundPosition: compact ? 'center 26%' : 'center 22%',
          backgroundRepeat: 'no-repeat',
        }}
      />

      {/* Velo scuro calibrato: lascia respirare lo sfondo imperiale mantenendo leggibilità AAA */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#070911]/25 via-[#070911]/35 to-[#06080f]/65 pointer-events-none" />

      {/* Filetti dorati superiore e inferiore (stile Broadcast TV Imperiale) */}
      <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-amber-500/30 via-amber-200/75 to-amber-500/30 pointer-events-none z-20" />
      <div className="absolute bottom-0 inset-x-0 h-[2px] bg-gradient-to-r from-amber-500/40 via-amber-300/80 to-amber-500/40 pointer-events-none z-20" />

      {/* Fascio di luce dorata globale all'incremento punti o bonus */}
      {sweepCounter > 0 && (
        <div
          key={sweepCounter}
          className="absolute inset-0 overflow-hidden pointer-events-none z-10"
        >
          <div className="w-[55%] h-full bg-gradient-to-r from-transparent via-amber-200/25 to-transparent broadcast-gold-sweep" />
        </div>
      )}

      {/* Griglia delle 3 Squadre */}
      <div
        className={`relative z-20 w-full h-full grid grid-cols-3 items-stretch ${
          compact ? 'gap-4 px-6 py-3' : 'gap-5 px-6 py-4'
        }`}
      >
        {teams.map((team, i) => {
          const status = teamStatuses[i] || {
            isHighlighted: false,
            isWinner: false,
            isExcluded: false,
          };
          const isScoring = Boolean(animatingTeams[i]);
          const isLeader = maxScore > 0 && (scores[i] || 0) === maxScore;
          const teamBonuses = bonuses[i] || [false, false, false, false];

          return (
            <div
              key={team.index}
              className={`relative flex flex-col justify-between rounded-2xl border backdrop-blur-md transition-all duration-200 ${
                compact ? 'px-4 py-2.5' : 'px-5 py-3.5'
              } ${
                status.isExcluded
                  ? 'bg-zinc-950/70 border-white/10 opacity-45 grayscale'
                  : status.isHighlighted
                  ? 'bg-[#10131e]/85 border-amber-300 broadcast-turn-pulse'
                  : status.isWinner
                  ? 'bg-[#0c1a16]/85 border-emerald-400/90 shadow-[0_0_24px_rgba(16,185,129,0.4)]'
                  : isScoring
                  ? `bg-[#0e121d]/75 ${team.activeBorder}`
                  : 'bg-[#090c14]/62 border-white/[0.15] shadow-[0_4px_18px_rgba(0,0,0,0.45)]'
              }`}
            >
              {/* Layer decorativo ritagliato ai bordi arrotondati (così il badge +Δ PT non viene mai tagliato) */}
              <div className="absolute inset-0 rounded-[15px] overflow-hidden pointer-events-none">
                <div
                  className={`absolute top-0 inset-x-0 ${compact ? 'h-1' : 'h-1.5'} ${team.barBg}`}
                />
                <div
                  className={`absolute inset-0 bg-gradient-to-tr ${team.glowBg} transition-opacity duration-300 ${
                    isScoring || status.isHighlighted ? 'opacity-100' : 'opacity-20'
                  }`}
                />
              </div>

              {/* Riga Superiore: Nome Squadra + Punteggio Animato */}
              <div className="relative z-10 flex items-center justify-between gap-3 pt-1">
                <div className="min-w-0 flex flex-col">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${team.barBg} ring-2 ring-white/30`}
                    />
                    <span
                      className={`font-black uppercase tracking-wider text-white truncate drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)] ${
                        compact ? 'text-xl' : 'text-2xl'
                      } ${status.isExcluded ? 'line-through opacity-75' : ''}`}
                    >
                      {team.name}
                    </span>
                  </div>

                  {/* Tag di stato compatto (altezza riservata fissa per zero CLS) */}
                  <div className="h-5 flex items-center gap-1.5 mt-0.5">
                    {status.isExcluded ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-400/30">
                        Esclusa
                      </span>
                    ) : status.isWinner ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/25 text-emerald-200 border border-emerald-400/40">
                        Risposta Esatta
                      </span>
                    ) : status.isHighlighted ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-amber-400 text-zinc-950">
                        {status.highlightLabel || 'In Turno'}
                      </span>
                    ) : isLeader ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-400/15 text-amber-200 border border-amber-300/30">
                        1° In Classifica
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold uppercase tracking-widest text-white/35">
                        Squadra {i + 1}
                      </span>
                    )}
                  </div>
                </div>

                <AnimatedTeamScore
                  score={scores[i] || 0}
                  compact={compact}
                  onAnimatingChange={(anim, delta) => handleTeamAnimChange(i, anim, delta)}
                />
              </div>

              {/* Riga Inferiore: I 4 Bonus della Squadra (come i 4 pallini nello schizzo) */}
              <div
                className={`relative z-10 grid grid-cols-4 ${
                  compact ? 'gap-1.5 mt-2' : 'gap-2 mt-3 pt-2.5 border-t border-white/[0.10]'
                }`}
              >
                {BROADCAST_BONUS_META.map((bonusMeta, bIdx) => {
                  const isOwned = Boolean(teamBonuses[bIdx]);
                  const isFlashing = Boolean(recentBonusFlash[`${i}_${bIdx}`]);
                  const customIcon = customBonusIcons?.[bIdx];

                  return (
                    <div
                      key={bonusMeta.key}
                      className={`flex items-center justify-center gap-1 rounded-xl border transition-all duration-200 ${
                        compact ? 'h-9 px-1.5' : 'h-12 px-1.5'
                      } ${
                        isOwned
                          ? 'bg-gradient-to-b from-amber-300/25 to-amber-500/15 border-amber-300/75 text-amber-100 shadow-[0_0_16px_rgba(251,191,36,0.28)]'
                          : 'bg-black/40 border-white/[0.09] text-white/30 opacity-50 grayscale'
                      } ${isFlashing ? 'broadcast-bonus-acquire ring-2 ring-amber-200' : ''}`}
                    >
                      {customIcon ? (
                        <img
                          src={assetUrl(customIcon)}
                          alt={bonusMeta.label}
                          className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} object-contain shrink-0`}
                        />
                      ) : (
                        <span
                          className={`leading-none shrink-0 ${compact ? 'text-base' : 'text-lg'}`}
                        >
                          {bonusMeta.emoji}
                        </span>
                      )}
                      <span
                        className={`font-extrabold uppercase tracking-tight whitespace-nowrap ${
                          compact ? 'text-[9px]' : 'text-[10px]'
                        } ${isOwned ? 'text-amber-100' : 'text-white/50'}`}
                      >
                        {bonusMeta.shortLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default BroadcastScoreBar;
