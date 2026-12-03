import React from 'react';
import { assetUrl } from '../lib/assetUrl';
import { formatScoreNumber } from '../lib/formatUtils';
import {
  SCOREBOARD_BAR_BG_PATH,
  type BroadcastFeedEvent,
  type BroadcastTeamVisual,
} from '../lib/broadcastLayout';

interface BroadcastSidebarProps {
  tournamentTitle: string;
  phaseBadge: string;
  gameTitle: string;
  questionLabel: string;
  scores: number[];
  bonuses: boolean[][];
  teams: BroadcastTeamVisual[];
  highlightedTeamIdx: number | null;
  highlightLabel: string;
  isNadiaActive: boolean;
  isBuzzerActive: boolean;
  feedEvents: BroadcastFeedEvent[];
  isConnected: boolean;
  className?: string;
  style?: React.CSSProperties;
}

const BroadcastSidebar: React.FC<BroadcastSidebarProps> = ({
  tournamentTitle,
  phaseBadge,
  gameTitle,
  questionLabel,
  scores,
  bonuses,
  teams,
  highlightedTeamIdx,
  highlightLabel,
  isNadiaActive,
  isBuzzerActive,
  feedEvents,
  isConnected,
  className = '',
  style,
}) => {
  // Classifica ordinata istantanea (1°, 2°, 3°)
  const rankedTeams = teams
    .map((team, i) => ({
      team,
      score: scores[i] || 0,
      bonusCount: (bonuses[i] || []).filter(Boolean).length,
    }))
    .sort((a, b) => b.score - a.score || a.team.index - b.team.index);

  const leaderScore = rankedTeams[0]?.score || 0;
  const maxBarScore = Math.max(leaderScore, 1000);
  const highlightedTeam =
    highlightedTeamIdx !== null && highlightedTeamIdx >= 0 && highlightedTeamIdx < 3
      ? teams[highlightedTeamIdx]
      : null;

  return (
    <aside
      className={`overflow-hidden select-none font-sans flex flex-col text-white ${className}`}
      style={{ position: 'relative', ...style }}
    >
      <style>{`
        @keyframes broadcastFeedIn {
          0% { opacity: 0; transform: translateY(-8px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        .broadcast-feed-in {
          animation: broadcastFeedIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
      `}</style>

      {/* Sfondo coerente con la barra punteggi */}
      <div
        className="absolute inset-0 bg-cover bg-bottom pointer-events-none opacity-60"
        style={{
          backgroundImage: `url("${assetUrl(SCOREBOARD_BAR_BG_PATH)}")`,
          backgroundRepeat: 'no-repeat',
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-[#080a12]/82 via-[#090c15]/86 to-[#06080f]/92 pointer-events-none" />

      {/* Filetto dorato verticale sul lato sinistro e orizzontale in alto */}
      <div className="absolute top-0 bottom-0 left-0 w-[2px] bg-gradient-to-b from-amber-300/80 via-amber-400/35 to-amber-500/20 pointer-events-none z-20" />
      <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-amber-300/80 via-amber-200/50 to-amber-500/25 pointer-events-none z-20" />

      <div className="relative z-10 flex flex-col h-full px-6 py-5 gap-4">
        {/* 1. INTESTAZIONE LOGO TORNEO & GIOCO ATTIVO */}
        <div className="pb-4 border-b border-white/[0.10] shrink-0">
          <div className="flex items-center justify-between gap-2.5 mb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-300/40 flex items-center justify-center p-1 shrink-0 shadow-[0_0_14px_rgba(251,191,36,0.2)]">
                <img
                  src={assetUrl('/Icone/finale/trofeo_vittoria.png')}
                  alt="IMPERIO"
                  className="w-full h-full object-contain"
                />
              </div>
              <span className="text-sm font-black uppercase tracking-[0.2em] text-amber-300 truncate">
                {tournamentTitle}
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider border shrink-0 ${
                isNadiaActive
                  ? 'bg-amber-400/20 text-amber-200 border-amber-300/50'
                  : 'bg-white/[0.06] text-zinc-200 border-white/[0.12]'
              }`}
            >
              {phaseBadge}
            </span>
          </div>

          <h2 className="text-[21px] font-black uppercase tracking-tight leading-tight text-white line-clamp-2">
            {gameTitle}
          </h2>
          <p className="mt-1 text-xs font-bold uppercase tracking-widest text-zinc-400">
            {questionLabel}
          </p>
        </div>

        {/* 2. STATO TURNO / PRENOTAZIONE LIVE (altezza compatta e pulita) */}
        <div className="shrink-0">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">
              Stato Pedana
            </span>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-300">
              <span
                className={`w-2 h-2 rounded-full ${
                  isBuzzerActive
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                    : 'bg-zinc-600'
                }`}
              />
              {isBuzzerActive ? 'Buzzer Attivo' : 'Buzzer Fermo'}
            </span>
          </div>

          {highlightedTeam ? (
            <div
              className={`relative overflow-hidden rounded-xl border px-4 py-3 flex items-center justify-between gap-3 bg-[#111522]/90 ${highlightedTeam.activeBorder}`}
            >
              <div className={`w-1.5 self-stretch rounded-full ${highlightedTeam.barBg}`} />
              <div className="flex-1 min-w-0">
                <span className="block text-[10px] font-black uppercase tracking-widest text-amber-300">
                  {highlightLabel}
                </span>
                <span className="block text-xl font-black uppercase tracking-wide text-white truncate">
                  {highlightedTeam.name}
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-amber-400 text-zinc-950 text-[11px] font-black uppercase tracking-wider shrink-0">
                LIVE
              </span>
            </div>
          ) : (
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-400">
                Nessuna prenotazione attiva
              </span>
              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                IN ATTESA
              </span>
            </div>
          )}
        </div>

        {/* 3. CLASSIFICA ORDINATA LIVE (1° / 2° / 3° con distacco) */}
        <div className="shrink-0">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">
              Classifica Live
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Punti &amp; Distacco
            </span>
          </div>

          <div className="space-y-2.5">
            {rankedTeams.map((entry, rankIdx) => {
              const gap = leaderScore - entry.score;
              const pct = leaderScore > 0 ? Math.max(8, Math.round((entry.score / maxBarScore) * 100)) : 8;

              return (
                <div
                  key={entry.team.index}
                  className="rounded-xl border border-white/[0.09] bg-black/40 px-3.5 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-black tabular-nums shrink-0 ${
                          rankIdx === 0 && leaderScore > 0
                            ? 'bg-amber-400 text-zinc-950'
                            : 'bg-white/[0.08] text-zinc-300'
                        }`}
                      >
                        {rankIdx + 1}°
                      </span>
                      <span className={`w-2 h-2 rounded-full shrink-0 ${entry.team.rankDot}`} />
                      <span className="text-sm font-extrabold uppercase tracking-wide text-white truncate">
                        {entry.team.name}
                      </span>
                    </div>

                    <div className="flex items-baseline gap-2 shrink-0">
                      {rankIdx > 0 && gap > 0 && (
                        <span className="text-[11px] font-bold tabular-nums text-zinc-400">
                          -{formatScoreNumber(gap)}
                        </span>
                      )}
                      <span className="text-base font-black tabular-nums text-white">
                        {formatScoreNumber(entry.score)}
                      </span>
                    </div>
                  </div>

                  {/* Barra proporzionale pulita */}
                  <div className="mt-2 h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${entry.team.barBg}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 4. CRONOLOGIA ULTIME AZIONI (Punti & Bonus live) */}
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">
              Ultime Assegnazioni
            </span>
            <span className="text-[10px] font-mono text-zinc-500">
              {feedEvents.length > 0 ? `${feedEvents.length}` : '—'}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden space-y-2">
            {feedEvents.length === 0 ? (
              <div className="h-full min-h-[100px] rounded-xl border border-dashed border-white/[0.08] bg-white/[0.02] flex items-center justify-center px-4 text-center">
                <p className="text-xs font-medium text-zinc-500">
                  I punti e i bonus assegnati in diretta appariranno qui in tempo reale.
                </p>
              </div>
            ) : (
              feedEvents.slice(0, 5).map((ev) => {
                const evTeam = teams[ev.teamIndex] || teams[0];
                const isPositive = ev.kind === 'score_up' || ev.kind === 'bonus_gain';
                return (
                  <div
                    key={ev.id}
                    className="broadcast-feed-in flex items-center justify-between gap-2.5 rounded-xl border border-white/[0.09] bg-black/45 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${evTeam.rankDot}`} />
                      <span className="text-xs font-extrabold uppercase tracking-wide text-zinc-100 truncate">
                        {ev.teamName}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-xs font-black tabular-nums shrink-0 border ${
                        ev.kind === 'bonus_gain'
                          ? 'bg-amber-400/20 text-amber-200 border-amber-300/40'
                          : ev.kind === 'bonus_use'
                          ? 'bg-zinc-700/60 text-zinc-300 border-white/15'
                          : isPositive
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
                          : 'bg-rose-500/20 text-rose-300 border-rose-400/35'
                      }`}
                    >
                      {ev.label}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Footer minimale con stato connessione */}
        <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-zinc-500 shrink-0">
          <span>IMPERIO BROADCAST</span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isConnected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
              }`}
            />
            {isConnected ? 'SYNC LIVE' : 'RICONNESSIONE'}
          </span>
        </div>
      </div>
    </aside>
  );
};

export default BroadcastSidebar;
