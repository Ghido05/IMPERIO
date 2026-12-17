import React, { useState, useEffect, useRef, useCallback } from "react";
import { useGameData } from './context/GameDataContext';
import { assetUrl, assetUrlCss } from './lib/assetUrl';
import { useSyncedState } from './hooks/useSyncedState';
import { useScores } from './context/ScoreContext';
import { ClassificaStaircaseSuspenseOverlay, type Box2SuspenseData } from './components/ClassificaStaircaseSuspenseOverlay';
import { CrystalRankingBox, CrystalNumberMarker } from './components/CrystalRankingBlocks';
import { box2SuspenseSoundFX } from './lib/box2SuspenseSoundFX';
import AutoFitText from './components/AutoFitText';

// ============================================================================
// Cronometro circolare (stile Box 4) — Manche Canzoni (Classifica Musicale)
// Parte dopo che la risposta della lista è stata rivelata (5 secondi)
// ============================================================================
export const CountdownTimer: React.FC<{ seconds: number; totalSeconds: number }> = ({ seconds, totalSeconds }) => {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.max(0, Math.min(1, seconds / totalSeconds));
  const strokeOffset = circumference * (1 - progress);

  const isUrgent = seconds <= 2;
  const strokeColor = isUrgent ? 'rgb(239 68 68)' : 'rgb(251 191 36)';
  const glowColor = isUrgent ? 'rgba(239,68,68,0.7)' : 'rgba(251,191,36,0.7)';
  const textColor = isUrgent ? 'text-red-400' : 'text-amber-400';

  return (
    <div className="flex flex-col items-center">
      <span className={`text-[9px] font-black uppercase tracking-widest mb-1.5 ${textColor}`}>TEMPO</span>
      <div className="relative w-[80px] h-[80px]">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
          <circle cx="60" cy="60" r={radius} fill="none" stroke="rgb(39 39 42)" strokeWidth="8" />
          <circle
            cx="60" cy="60" r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeOffset}
            className="transition-[stroke-dashoffset] duration-100 ease-linear"
            style={{ filter: `drop-shadow(0 0 8px ${glowColor})` }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className={`text-3xl font-black tabular-nums leading-none ${textColor}`}>
            {Math.ceil(seconds)}
          </span>
          <span className={`text-[8px] font-black uppercase tracking-wider mt-0.5 ${textColor}/60`}>sec</span>
        </div>
      </div>
    </div>
  );
};

interface SolutionProps {
  isVisible: boolean;
  revealAll?: boolean;
  onClose?: () => void;
  isPresenter?: boolean;
  noPoints?: boolean;
}

// Componente per la Soluzione Finale (senza assegnazione punti e intestazioni superflue, con spazio per artista/dettagli)
const Solution: React.FC<SolutionProps> = ({ isVisible, revealAll = false, onClose, isPresenter = false, noPoints = false }) => {
  const gameData = useGameData();
  if (!gameData) return null;

  const soluzioneTitolo = (gameData as any).soluzione?.titolo || gameData.soluzioneTesto || 'Soluzione';
  const rawArtista = String((gameData as any).soluzione?.artista || '').trim().replace(/^[-–—\s]+/, '').replace(/[-–—\s]+$/, '');
  const rawAnno = String((gameData as any).soluzione?.anno || '').trim().replace(/^[-–—\s]+/, '').replace(/[-–—\s]+$/, '');
  const subtitle = (rawArtista && rawAnno)
    ? (rawArtista.toLowerCase() === rawAnno.toLowerCase() ? rawArtista : `${rawArtista} - ${rawAnno}`)
    : (rawArtista || rawAnno);

  if (revealAll && isVisible) {
    return (
      <div className="absolute bottom-4 left-4 z-50 px-6 py-4 rounded-2xl border border-[#792ba6]/50 bg-slate-900/90 backdrop-blur-lg shadow-[0_10px_30px_rgba(0,0,0,0.5)] border-l-4 border-l-[#792ba6] max-w-md pointer-events-auto animate-zoom-in">
        <span className="text-[9px] font-black text-purple-300 uppercase tracking-widest block mb-1">Soluzione Finale</span>
        <h2 className="text-xl font-black text-white leading-tight">
          {soluzioneTitolo}
        </h2>
        {subtitle && (
          <p className="text-xs font-semibold text-slate-400 mt-0.5">
            {subtitle}
          </p>
        )}
      </div>
    );
  }

  if (!isVisible && !revealAll) {
    return null;
  }

  return (
    <div 
      className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/60 backdrop-blur-md animate-fade-in"
      onClick={isPresenter ? onClose : undefined}
    >
      <div 
        className="relative group flex flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Bagliore retrostante purple-blue */}
        <div className="absolute -inset-10 bg-gradient-to-r from-[#792ba6] to-blue-600 rounded-full blur-3xl opacity-30 group-hover:opacity-50 transition duration-1000" />
        
        <div 
          className="relative text-center space-y-6 px-12 py-10 border-[#0f2d54] bg-[#792ba6]/90 backdrop-blur-2xl shadow-[0_0_50px_rgba(121,43,166,0.6)] overflow-hidden w-[40vw] max-w-[90%]"
          style={{ 
            borderWidth: "clamp(4px, 0.5208vw, 10px)",
            borderRadius: "clamp(6px, 0.5208vw, 12px)"
          }}
        >
          {/* Effetto luce che scorre */}
          <div className="absolute top-0 -left-[100%] w-[200%] h-full bg-gradient-to-r from-transparent via-white/10 to-transparent skew-x-12 group-hover:left-[100%] transition-all duration-1000 ease-in-out" />

          {/* Pulsante chiusura discreto in alto a destra (solo relatore) */}
          {isPresenter && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="absolute top-3 right-3 text-white/60 hover:text-white bg-black/40 hover:bg-black/70 rounded-full w-8 h-8 flex items-center justify-center text-xs font-black border border-white/20 transition-all z-20 cursor-pointer"
              title="Torna alla lista (Esc / S)"
            >
              ✕
            </button>
          )}

          {/* Badge Punti Soluzione */}
          {noPoints ? (
            <div className="inline-flex items-center gap-2 px-5 py-1.5 rounded-full bg-slate-800/70 border border-white/25 text-slate-200 font-black text-xs md:text-sm uppercase tracking-widest shadow-lg">
              <span>👁️</span> SOLUZIONE • 0 PT
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-5 py-1.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 font-black text-xs md:text-sm uppercase tracking-widest shadow-lg">
              <span>⭐</span> +5.000 PT
            </div>
          )}

          <h2 className="text-[clamp(24px,3vw,56px)] font-black text-white tracking-tight leading-tight animate-zoom-in drop-shadow-[0_2px_10px_rgba(0,0,0,0.5)]">
            {soluzioneTitolo}
          </h2>

          {subtitle && (
            <>
              <div className="h-[2px] w-24 bg-gradient-to-r from-[#00ff00] to-yellow-400 mx-auto rounded-full" />
              <p className="text-[clamp(14px,1.2vw,24px)] font-light text-white/70 tracking-[0.2em] uppercase animate-fade-up">
                {subtitle}
              </p>
            </>
          )}

          {/* Pulsante per tornare esplicitamente sulla lista (solo relatore) */}
          {isPresenter && onClose && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl bg-white/20 hover:bg-white/30 active:scale-95 border border-white/30 text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer shadow-lg inline-flex items-center gap-2 hover:shadow-cyan-500/20"
              >
                <span>↩</span> Torna alla lista
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const ClassificaMusicaleBoard = ({ 
  interactive = true, 
  revealAll = false,
  isPresenter = false
}: { 
  interactive?: boolean; 
  revealAll?: boolean;
  isPresenter?: boolean;
}): React.JSX.Element => {
  const gameData = useGameData();
  if (!gameData) return <div className="text-white flex items-center justify-center w-full h-full">In attesa di dati...</div>;

  const slideId = gameData.slideId ?? 'sandbox';

  const { scores, addScore } = useScores();
  const questionNum = React.useMemo(() => {
    const match = slideId.match(/q(\d+)/);
    return match ? parseInt(match[1], 10) : 1;
  }, [slideId]);

  const [step, setStep] = useSyncedState<number>(`playstate_${slideId}_step`, revealAll ? 2 : 0);
  const effectiveStep = revealAll ? 2 : step;

  const [revealed, setRevealed] = useSyncedState<Record<number, boolean>>(`playstate_${slideId}_revealed`, {});
  const [, setPointsAssigned] = useSyncedState<Record<number, number>>(`playstate_${slideId}_points`, {});
  const [, setLatestClue] = useSyncedState<number>(`playstate_${slideId}_latest`, 0);
  const [showTitle, setShowTitle] = useSyncedState(`playstate_${slideId}_showtitle`, false);
  const [showSolution, setShowSolution] = useSyncedState(`playstate_${slideId}_showsolution`, false);
  const [isPlaying, setIsPlaying] = useSyncedState<boolean>(`playstate_${slideId}_playing`, false);
  const [playTrigger, setPlayTrigger] = useSyncedState<number>(`playstate_${slideId}_play_trigger`, 0);
  const [solutionAwarded, setSolutionAwarded] = useSyncedState<boolean>(`playstate_${slideId}_solution_awarded`, false);
  const [solutionNoPoints, setSolutionNoPoints] = useSyncedState<boolean>(`playstate_${slideId}_solution_no_points`, false);
  const [activeSuspense, setActiveSuspense] = useSyncedState<Box2SuspenseData | null>(`playstate_${slideId}_suspense`, null);
  const [turnOffset, setTurnOffset] = useSyncedState<number>(`playstate_${slideId}_turn_offset`, 0);
  const [box2StarterIdx, setBox2StarterIdx] = useSyncedState<number | null>('playstate_box2_starter_idx', null);
  const [box2ActiveTeamIdx, setBox2ActiveTeamIdx] = useSyncedState<number | null>('playstate_box2_active_team_idx', null);
  const box2ActiveTeamIdxRef = useRef<number | null>(box2ActiveTeamIdx);
  box2ActiveTeamIdxRef.current = box2ActiveTeamIdx;
  const lastTurnAdvanceKeyRef = useRef<string | number | null>(null);
  
  // ── Segnalazione Errore Risposta con X centrale a schermo ───────────────────
  const [showError, setShowError] = useSyncedState<boolean>(`playstate_${slideId}_show_error`, false);
  const prevShowErrorRef = useRef<boolean>(showError);

  // ── Cronometro sincronizzato (stile Box 4) — Manche Canzoni ────────────────
  // 5s automatici dopo lo stem per tentare la canzone; 7s manuali [C] per rispondere alla lista
  const [timerEndAt, setTimerEndAt] = useSyncedState<number>(`playstate_${slideId}_timer_end`, 0);
  const [timerTotalSeconds, setTimerTotalSeconds] = useSyncedState<number>(`playstate_${slideId}_timer_total`, 5);
  const [timerDisplay, setTimerDisplay] = useState(0);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevTimerDisplayRef = useRef(0);
  const gongPlayedForRef = useRef<number>(0);
  const suppressNextAutoTimerRef = useRef<boolean>(false);

  const shouldPlayAudio = React.useMemo(() => {
    if (!interactive) return false;
    const mode = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('mode') : null;
    const isSandbox = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('sandbox') === 'true' : false;
    if (mode === 'games' || mode === 'scores' || mode === 'broadcast' || mode === 'broadcast-hud' || mode === 'ipad' || mode === 'obs-remote') return false;
    return isPresenter || mode === 'presenter' || isSandbox || !mode;
  }, [interactive, isPresenter]);
  const isController = shouldPlayAudio;

  // Callback richiamata al termine della riproduzione di uno stem
  const handleAudioStemEnded = React.useCallback((pos: number) => {
    console.log(`[ClassificaMusicale] Stem ${pos} terminato`);
    isPlayingStemsRef.current = false;
    setIsPlaying(false);
  }, [setIsPlaying]);

  const handleAudioStemEndedRef = useRef(handleAudioStemEnded);
  handleAudioStemEndedRef.current = handleAudioStemEnded;

  // Sincronizzazione automatica del timer 5s:
  // 1. Quando la traccia audio termina di suonare (transizione isPlaying: true -> false) e la scalinata è già chiusa
  const prevIsPlayingRef = useRef<boolean>(isPlaying);
  useEffect(() => {
    const wasPlaying = prevIsPlayingRef.current;
    prevIsPlayingRef.current = isPlaying;

    if (!isController) return;
    if (wasPlaying && !isPlaying) {
      if (suppressNextAutoTimerRef.current) {
        suppressNextAutoTimerRef.current = false;
        return;
      }
      if (!activeSuspense && !showSolution && !solutionAwarded) {
        console.log('[ClassificaMusicale] Traccia audio terminata: avvio cronometro 5s');
        setTimerTotalSeconds(5);
        setTimerEndAt(Date.now() + 5000);
      }
    }
  }, [isController, isPlaying, activeSuspense, showSolution, solutionAwarded, setTimerTotalSeconds, setTimerEndAt]);

  // 2. Quando la scalinata termina e si chiude (transizione activeSuspense: aperto -> null)
  const prevActiveSuspenseRef = useRef<Box2SuspenseData | null>(activeSuspense);
  useEffect(() => {
    const wasSuspense = prevActiveSuspenseRef.current;
    prevActiveSuspenseRef.current = activeSuspense;

    if (!isController) return;
    if (wasSuspense && !activeSuspense) {
      if (wasSuspense.isError) return;
      // Se l'audio NON sta suonando (perché già terminato durante la scalinata o perché l'indizio non ha audio)
      if (!isPlaying && !showSolution && !solutionAwarded) {
        console.log('[ClassificaMusicale] Scalinata chiusa e nessun audio attivo: avvio cronometro 5s');
        setTimerTotalSeconds(5);
        setTimerEndAt(Date.now() + 5000);
      }
    }
  }, [isController, activeSuspense, isPlaying, showSolution, solutionAwarded, setTimerTotalSeconds, setTimerEndAt]);

  // Nomi squadre sincronizzati da setup
  const [syncedTeamNames] = useSyncedState<string[] | null>('playstate_team_names', null);
  const [fallbackTeamNames] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('imperio_quiz_setup_config_v1') || localStorage.getItem('imperio_quiz_setup');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.punteggi?.nomiSquadre && Array.isArray(parsed.punteggi.nomiSquadre)) {
          return parsed.punteggi.nomiSquadre;
        }
      }
    } catch {}
    return ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'];
  });
  const teamNames =
    (Array.isArray(syncedTeamNames) && syncedTeamNames.length === 3 ? syncedTeamNames : null) ||
    fallbackTeamNames;

  const audiosRef = React.useRef<Record<number, HTMLAudioElement>>({});
  const finalAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const isPlayingStemsRef = React.useRef(false);
  const isFadingOutRef = React.useRef(false);

  // Stringa identificativa degli stems per evitare ri-creazioni audio a ogni re-render padre
  const stemsAudioKey = React.useMemo(() => {
    return (gameData.elementi || [])
      .map((el: any) => `${el?.posizione ?? ''}:${el?.audio ?? ''}`)
      .join('|');
  }, [gameData.elementi]);
  const canzoneFinaleUrl = (gameData as any).canzoneFinale || '';

  // Funzione di utilità per fermare e zittire istantaneamente e completamente tutti gli stems
  const stopAndMuteAllStems = React.useCallback(() => {
    isPlayingStemsRef.current = false;
    Object.values(audiosRef.current).forEach(a => {
      try {
        a.pause();
        a.currentTime = 0;
        a.volume = 0;
        a.muted = true;
      } catch (e) {
        console.warn("Errore stop stem:", e);
      }
    });
  }, []);

  // Inizializza gli audio stems e l'audio finale (stabile, si attiva solo al cambio slide o traccia)
  useEffect(() => {
    if (!interactive) {
      stopAndMuteAllStems();
      if (finalAudioRef.current) {
        try {
          finalAudioRef.current.pause();
          finalAudioRef.current.currentTime = 0;
          finalAudioRef.current.removeAttribute('src');
          finalAudioRef.current.load();
        } catch (e) {}
        finalAudioRef.current = null;
      }
      return;
    }

    // Ferma eventuali tracce precedenti
    stopAndMuteAllStems();
    if (finalAudioRef.current) {
      try {
        finalAudioRef.current.pause();
        finalAudioRef.current.currentTime = 0;
        finalAudioRef.current.removeAttribute('src');
        finalAudioRef.current.load();
      } catch (e) {}
      finalAudioRef.current = null;
    }

    // Stems (nel relatore partono e restano rigorosamente mutati con volume 0)
    const newAudios: Record<number, HTMLAudioElement> = {};
    (gameData.elementi || []).forEach((el: any) => {
      if (el?.audio) {
        const audio = new Audio(assetUrl(el.audio));
        audio.loop = false; // NON ripartono automaticamente alla fine
        audio.volume = 0;   // Partono tutti mutati
        audio.muted = true;

        audio.addEventListener('ended', () => {
          handleAudioStemEndedRef.current(el.posizione);
        });
        audio.addEventListener('error', (err) => {
          console.warn(`[ClassificaMusicale] Errore caricamento traccia ${el.posizione}:`, err);
          handleAudioStemEndedRef.current(el.posizione);
        });

        newAudios[el.posizione] = audio;
      }
    });
    audiosRef.current = newAudios;

    // Canzone finale della soluzione
    if (canzoneFinaleUrl) {
      const finAudio = new Audio(assetUrl(canzoneFinaleUrl));
      finAudio.loop = false;
      finAudio.volume = shouldPlayAudio ? 1 : 0;
      finAudio.muted = !shouldPlayAudio;
      finalAudioRef.current = finAudio;
    }

    return () => {
      stopAndMuteAllStems();
      try {
        localStorage.setItem(`playstate_${slideId}_playing`, 'false');
      } catch (e) {}
      Object.values(audiosRef.current).forEach(a => {
        try {
          a.removeAttribute('src');
          a.load();
        } catch (e) {}
      });
      audiosRef.current = {};
      if (finalAudioRef.current) {
        try {
          finalAudioRef.current.pause();
          finalAudioRef.current.currentTime = 0;
          finalAudioRef.current.removeAttribute('src');
          finalAudioRef.current.load();
        } catch (e) {}
        finalAudioRef.current = null;
      }
    };
  }, [interactive, isPresenter, slideId, canzoneFinaleUrl, stemsAudioKey, stopAndMuteAllStems]);

  // Smuta gli stems in base ai clue rivelati (SOLO se la soluzione NON è attiva e non è già stata assegnata)
  useEffect(() => {
    if (!interactive) return;

    if (showSolution || solutionAwarded) {
      // Se la soluzione è attiva o è già stata svelata/assegnata, NESSUNO stem deve mai avere volume > 0 o suonare
      stopAndMuteAllStems();
      return;
    }

    // Altrimenti, abilita il volume solo degli indizi svelati e silenzia gli altri
    Object.keys(revealed).forEach(key => {
      const clue = Number(key);
      const stemAudio = audiosRef.current[clue];
      if (stemAudio) {
        if (revealed[clue]) {
          if (!isFadingOutRef.current) {
            stemAudio.muted = !shouldPlayAudio;
            stemAudio.volume = shouldPlayAudio ? 1 : 0;
          }
        } else {
          stemAudio.volume = 0;
          stemAudio.muted = true;
        }
      }
    });
  }, [revealed, showSolution, solutionAwarded, interactive, shouldPlayAudio, stopAndMuteAllStems]);

  // Traccia l'ultimo trigger gestito per evitare di ri-eseguire trigger passati memorizzati al mount della slide
  const lastTriggerRef = React.useRef<number>(playTrigger);

  // Scatena la riproduzione sincronizzata da capo su tutti gli schermi collegati (Presenter, GamesView, ecc.)
  useEffect(() => {
    if (!interactive || !playTrigger || showSolution || solutionAwarded) return;
    if (playTrigger === lastTriggerRef.current) return;
    lastTriggerRef.current = playTrigger;

    isPlayingStemsRef.current = true;
    Object.values(audiosRef.current).forEach(a => {
      try {
        a.currentTime = 0;
        const p = a.play();
        if (p !== undefined) p.catch(err => console.log("Errore riproduzione stem trigger:", err));
      } catch (err) {}
    });
  }, [playTrigger, interactive, showSolution, solutionAwarded]);

  // Gestione Play / Pausa globale sincronizzata (es. comando tastiera M)
  const isInitialMountPlayingRef = React.useRef(true);
  useEffect(() => {
    if (!interactive) return;

    if (isInitialMountPlayingRef.current) {
      isInitialMountPlayingRef.current = false;
      // All'avvio della slide, non avviare autoplay anche se isPlaying era precedentemente true
      if (isPlaying) {
        setIsPlaying(false);
      }
      return;
    }

    if (showSolution) {
      // Quando la soluzione è attiva, gli stems sono categoricamente fermati e mutati
      stopAndMuteAllStems();
      if (finalAudioRef.current) {
        if (isPlaying) {
          if (finalAudioRef.current.paused) {
            finalAudioRef.current.play().catch(err => console.log("Errore play finale:", err));
          }
        } else {
          finalAudioRef.current.pause();
        }
      }
      return;
    }

    // Se la soluzione è già stata svelata/assegnata, NON ripartire con gli stems in automatico
    if (solutionAwarded) {
      stopAndMuteAllStems();
      return;
    }

    if (!isPlaying) {
      isPlayingStemsRef.current = false;
      stopAndMuteAllStems();
    } else {
      isPlayingStemsRef.current = true;
      Object.values(audiosRef.current).forEach(a => {
        try {
          if (a.ended || a.currentTime >= a.duration) {
            a.currentTime = 0;
          }
          if (a.paused) {
            const p = a.play();
            if (p !== undefined) p.catch(err => console.log("Errore resume stem:", err));
          }
        } catch (err) {}
      });
    }
  }, [isPlaying, interactive, showSolution, solutionAwarded, setIsPlaying, stopAndMuteAllStems]);

  // Quando viene mostrata la soluzione, ferma tutti gli stems e riproduce solo la canzone finale
  const isInitialMountSolutionRef = React.useRef(true);
  useEffect(() => {
    if (!interactive) return;

    if (showSolution) {
      // 1. ZITTISCI E FERMA ALL'ISTANTE TUTTI GLI STEMS
      stopAndMuteAllStems();

      // Evita di far ripartire la canzone finale al caricamento/ritorno sulla slide se era già stata svelata in precedenza
      if (isInitialMountSolutionRef.current) {
        isInitialMountSolutionRef.current = false;
        return;
      }

      // 2. Riproduci ESCLUSIVAMENTE la canzone finale della soluzione (singola istanza pulita)
      if (finalAudioRef.current) {
        try {
          finalAudioRef.current.currentTime = 0;
          finalAudioRef.current.muted = !shouldPlayAudio;
          finalAudioRef.current.volume = shouldPlayAudio ? 1 : 0;
          const p = finalAudioRef.current.play();
          if (p !== undefined) {
            p.catch(err => console.log("Errore riproduzione canzone finale:", err));
          }
        } catch (err) {
          console.log("Errore riproduzione canzone finale:", err);
        }
      }
    } else {
      isInitialMountSolutionRef.current = false;
      // Se la soluzione viene nascosta/resettata, ferma la canzone finale
      if (finalAudioRef.current) {
        try {
          finalAudioRef.current.pause();
          finalAudioRef.current.currentTime = 0;
        } catch (e) {}
      }
      // Assicura che tornando alla lista gli strumenti NON ripartano
      stopAndMuteAllStems();
      setIsPlaying(false);
    }
  }, [showSolution, interactive, shouldPlayAudio, stopAndMuteAllStems, setIsPlaying]);

  const getPhraseStyle = (clue: number, isRevealed: boolean) => {
    if (!isRevealed) return "bg-white/5 border border-white/10";
    
    // 4 tonalità di Azzurro/Blu (dalla più chiara alla più scura)
    if (clue === 1) return "bg-[#00b3f6] text-white";
    if (clue === 2) return "bg-[#0099ff] text-white";
    if (clue === 3) return "bg-[#007acc] text-white";
    if (clue === 4) return "bg-[#005c8a] text-white";
    
    // 2 tonalità di Verde (dalla più chiara alla più scura)
    if (clue === 5) return "bg-[#00ff00] text-[#1b1b1b]";
    if (clue === 6) return "bg-[#00b300] text-white";
    
    // 1 tonalità di Giallo
    return "bg-[#f7f700] text-[#1b1b1b]"; // clue 7
  };

  const getInstrumentIcon = (audioPath?: string, text?: string, frase?: string): string => {
    const combined = `${audioPath || ''} ${text || ''} ${frase || ''}`.toLowerCase();
    
    // 1. Batteria / Percussioni
    if (combined.includes('batteria') || combined.includes('drum') || combined.includes('percuss') || combined.includes('cassa') || combined.includes('rullante')) {
      return 'Icone/classifica_musicale/batteria.svg';
    }
    // 2. Basso (prima di chitarra per evitare conflitti)
    if (combined.includes('basso') || combined.includes('bass') || combined.includes('contrabbasso')) {
      return 'Icone/classifica_musicale/basso.svg';
    }
    // 3. Chitarra Elettrica
    if (
      combined.includes('chitarra elettrica') || 
      combined.includes('elettr') || 
      combined.includes('electric guitar')
    ) {
      return 'Icone/classifica_musicale/chitarra_elettrica.svg';
    }
    // 4. Chitarra Acustica / Classica / Generica
    if (
      combined.includes('chitarra') || 
      combined.includes('guitar') || 
      combined.includes('acustic') || 
      combined.includes('acustica') ||
      combined.includes('classica')
    ) {
      return 'Icone/classifica_musicale/chitarra_acustica.svg';
    }
    // 5. Pianoforte
    if (
      combined.includes('pianoforte') || 
      combined.includes('piano') || 
      combined.includes('grand piano') ||
      combined.includes('pianino') ||
      combined.includes('pfe')
    ) {
      return 'Icone/classifica_musicale/pianoforte.svg';
    }
    // 6. Sintetizzatore / Tastiera / Synth
    if (
      combined.includes('sintetizzatore') || 
      combined.includes('synth') || 
      combined.includes('tastiera') || 
      combined.includes('keyboard') || 
      combined.includes('lead') || 
      combined.includes('square') || 
      combined.includes('elettronico')
    ) {
      return 'Icone/classifica_musicale/sintetizzatore.svg';
    }
    // 7. Archi / Violino / Viola / Cello / Arpa
    if (
      combined.includes('violino') || 
      combined.includes('archi') || 
      combined.includes('viola') || 
      combined.includes('violoncello') || 
      combined.includes('cello') || 
      combined.includes('strings') ||
      combined.includes('arpa')
    ) {
      return 'Icone/classifica_musicale/archi.svg';
    }
    // 8. Voce / Coro / Cantato / Vocal
    if (
      combined.includes('voce') || 
      combined.includes('coro') || 
      combined.includes('canto') || 
      combined.includes('cantato') || 
      combined.includes('vocal') || 
      combined.includes('voice') ||
      combined.includes('sing') ||
      combined.includes('coristi')
    ) {
      return 'Icone/classifica_musicale/voce.svg';
    }
    // 9. Flauto / Fiati
    if (
      combined.includes('flauto') || 
      combined.includes('fluato') || 
      combined.includes('flute') || 
      combined.includes('ottavino') ||
      combined.includes('fiati')
    ) {
      return 'Icone/classifica_musicale/flauto.svg';
    }
    // 10. Tromba / Ottoni / Brass
    if (
      combined.includes('tromba') || 
      combined.includes('ottoni') || 
      combined.includes('ottone') || 
      combined.includes('brass') || 
      combined.includes('trombone') || 
      combined.includes('corno') ||
      combined.includes('tuba')
    ) {
      return 'Icone/classifica_musicale/tromba.svg';
    }
    // 11. Sassofono / Sax
    if (combined.includes('sassofono') || combined.includes('sax') || combined.includes('saxofono')) {
      return 'Icone/classifica_musicale/sassofono.svg';
    }
    // 12. Organo
    if (combined.includes('organo') || combined.includes('organ') || combined.includes('hammond')) {
      return 'Icone/classifica_musicale/organo.svg';
    }
    // Default musicale
    return 'Icone/classifica_musicale/musica_default.svg';
  };

  // Suono gong / avviso scadenza del timer tramite Web Audio API
  const playTimerGong = useCallback(() => {
    if (!shouldPlayAudio) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      [220, 277, 330, 440].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.015);
        gain.gain.setValueAtTime(0.12 / (i + 1), now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.6);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.015);
        osc.stop(now + 1.7);
      });
      setTimeout(() => ctx.close().catch(() => {}), 1900);
    } catch (e) {}
  }, [shouldPlayAudio]);

  // Aggiorna il display del cronometro locale in tempo reale
  useEffect(() => {
    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    if (!timerEndAt) {
      setTimerDisplay(0);
      prevTimerDisplayRef.current = 0;
      return;
    }
    const update = () => {
      const remaining = (timerEndAt - Date.now()) / 1000;
      if (remaining <= 0) {
        setTimerDisplay(0);
        if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      } else {
        setTimerDisplay(remaining);
      }
    };
    update();
    timerIntervalRef.current = setInterval(update, 50);
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [timerEndAt]);

  // Gong sonoro alla scadenza del timer (transizione da >0 a 0)
  useEffect(() => {
    if (
      interactive &&
      timerEndAt > 0 &&
      prevTimerDisplayRef.current > 0 &&
      timerDisplay <= 0 &&
      gongPlayedForRef.current !== timerEndAt
    ) {
      gongPlayedForRef.current = timerEndAt;
      playTimerGong();
    }
    prevTimerDisplayRef.current = timerDisplay;
  }, [timerDisplay, timerEndAt, interactive, playTimerGong]);

  // Se viene mostrata la soluzione, ferma il timer
  useEffect(() => {
    if (showSolution) {
      setTimerEndAt(0);
    }
  }, [showSolution, setTimerEndAt]);

  // Cleanup intervallo timer all'unmount
  useEffect(() => {
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, []);

  const getBox2StarterIdx = React.useCallback((): number => {
    if (box2StarterIdx !== null && !Number.isNaN(box2StarterIdx)) {
      return ((box2StarterIdx % 3) + 3) % 3;
    }
    const saved = localStorage.getItem('playstate_box2_starter_idx');
    if (saved !== null && saved !== 'null') {
      const parsed = parseInt(saved, 10);
      if (!Number.isNaN(parsed)) return ((parsed % 3) + 3) % 3;
    }
    let lowestIdx = 0;
    for (let i = 1; i < scores.length; i++) {
      if (Number(scores[i]) < Number(scores[lowestIdx])) {
        lowestIdx = i;
      }
    }
    if (isController) {
      setBox2StarterIdx(lowestIdx);
      localStorage.setItem('playstate_box2_starter_idx', lowestIdx.toString());
    }
    return lowestIdx;
  }, [box2StarterIdx, scores, isController, setBox2StarterIdx]);

  const questionStarterIdx = (((getBox2StarterIdx() + (questionNum - 1)) % 3) + 3) % 3;

  const getCluePoints = React.useCallback((clueNum: number) => {
    if (clueNum >= 1 && clueNum <= 4) return 1000;
    if (clueNum === 5 || clueNum === 6) return 2000;
    if (clueNum === 7) return 3000;
    return 0;
  }, []);

  const getActiveTeamIdx = React.useCallback((): number => {
    const refVal = box2ActiveTeamIdxRef.current;
    if (refVal !== null && !Number.isNaN(refVal)) {
      return ((refVal % 3) + 3) % 3;
    }
    const savedActive = localStorage.getItem('playstate_box2_active_team_idx');
    if (savedActive !== null && savedActive !== 'null') {
      const parsed = parseInt(savedActive, 10);
      if (!Number.isNaN(parsed)) return ((parsed % 3) + 3) % 3;
    }
    return (((questionStarterIdx + turnOffset) % 3) + 3) % 3;
  }, [questionStarterIdx, turnOffset]);

  const advanceToNextTeam = React.useCallback((dedupeKey?: string | number) => {
    if (!isController) return;
    if (dedupeKey !== undefined) {
      if (lastTurnAdvanceKeyRef.current === dedupeKey) return;
      lastTurnAdvanceKeyRef.current = dedupeKey;
    }
    const currentIdx = getActiveTeamIdx();
    const nextIdx = (currentIdx + 1) % 3;
    box2ActiveTeamIdxRef.current = nextIdx;
    setBox2ActiveTeamIdx(nextIdx);
    setTurnOffset(prev => prev + 1);
    const stringified = JSON.stringify(nextIdx);
    localStorage.setItem('playstate_box2_active_team_idx', stringified);
    window.dispatchEvent(new CustomEvent('local-storage-update', {
      detail: { key: 'playstate_box2_active_team_idx', value: stringified }
    }));
  }, [isController, getActiveTeamIdx, setBox2ActiveTeamIdx, setTurnOffset]);

  const triggerRevealClue = React.useCallback((numKey: number) => {
    if (effectiveStep < 1) return; // Non rivelare prima dello step 1
    if (showSolution) return; // Non avviare né toccare se la soluzione è già attiva
    if (showError) return; // Non avviare se c'è l'errore X a schermo
    if (revealed[numKey]) return;
    if (activeSuspense) return;

    setTimerEndAt(0);
    const targetTeamIdx = getActiveTeamIdx();
    const cluePoints = getCluePoints(numKey);
    const el = gameData.elementi?.[numKey - 1];
    const clueText = el?.testo || `Strumento ${numKey}`;
    const clueIcon = getInstrumentIcon(el?.audio, el?.testo, el?.frase);

    setActiveSuspense({
      clueIndex: numKey,
      teamIdx: targetTeamIdx,
      timestamp: Date.now(),
      totalClues: 7,
      points: cluePoints,
      clueText: clueText,
      clueIcon: clueIcon,
      clueFrase: el?.frase,
      isError: false,
    });
  }, [effectiveStep, showSolution, showError, revealed, activeSuspense, setTimerEndAt, getActiveTeamIdx, getCluePoints, gameData.elementi, getInstrumentIcon, setActiveSuspense]);

  const triggerErrorSuspense = React.useCallback(() => {
    if (effectiveStep < 1) return;
    if (showSolution) return;
    if (showError) return; // Non avviare se c'è l'errore X a schermo
    if (activeSuspense) return;

    setTimerEndAt(0);
    const targetTeamIdx = getActiveTeamIdx();

    setActiveSuspense({
      clueIndex: 0,
      teamIdx: targetTeamIdx,
      timestamp: Date.now(),
      totalClues: 7,
      points: 0,
      clueText: 'RISPOSTA NON IN CLASSIFICA',
      isError: true,
    });
  }, [effectiveStep, showSolution, showError, activeSuspense, setTimerEndAt, getActiveTeamIdx, setActiveSuspense]);

  // Errore quando viene tentata la risposta o scade il tempo (Grande X Rossa a schermo, passa alla squadra successiva)
  const triggerAnswerError = React.useCallback(() => {
    if (activeSuspense || showError) return; // Non sovrapporre se la scalinata o l'errore è già in corso
    if (shouldPlayAudio) box2SuspenseSoundFX.resume();
    if (isPlaying && !showSolution) {
      suppressNextAutoTimerRef.current = true;
      stopAndMuteAllStems();
      setIsPlaying(false);
    }
    setTimerEndAt(0);
    setShowError(true);
    advanceToNextTeam();
  }, [activeSuspense, showError, shouldPlayAudio, isPlaying, showSolution, stopAndMuteAllStems, setIsPlaying, setTimerEndAt, setShowError, advanceToNextTeam]);

  // Gestione spegnimento automatico errore X dopo 900ms (e suono singolo su transizione false -> true)
  useEffect(() => {
    const wasError = prevShowErrorRef.current;
    prevShowErrorRef.current = showError;
    if (showError) {
      if (!wasError && shouldPlayAudio) {
        box2SuspenseSoundFX.playErrorReveal();
      }
      const timer = setTimeout(() => setShowError(false), 900);
      return () => clearTimeout(timer);
    }
  }, [showError, setShowError, shouldPlayAudio]);

  const handleCloseSolution = React.useCallback(() => {
    setShowSolution(false);
    setIsPlaying(false);
    stopAndMuteAllStems();
    setTimerEndAt(0);
  }, [setShowSolution, setIsPlaying, stopAndMuteAllStems, setTimerEndAt]);

  const handleSuspenseReveal = React.useCallback((clueNum: number, targetTeamIdx: number, points: number) => {
    // Solo la finestra di controllo assegna i punti e aggiorna lo stato sincronizzato per evitare doppi conteggi tra finestre
    if (!isController) return;
    const storageKey = `playstate_${slideId}_score_awarded_${clueNum}`;
    if (!localStorage.getItem(storageKey)) {
      localStorage.setItem(storageKey, 'true');
      addScore(targetTeamIdx, points);
    }
    setRevealed(prev => ({ ...prev, [clueNum]: true }));
    setPointsAssigned(prev => ({ ...prev, [clueNum]: targetTeamIdx + 1 }));
    setLatestClue(clueNum);

    // Controlliamo se questo indizio ha una traccia audio configurata
    const clueAudio = gameData.elementi?.[clueNum - 1]?.audio;
    if (clueAudio) {
      setPlayTrigger(Date.now());
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
  }, [slideId, isController, addScore, setRevealed, setPointsAssigned, setLatestClue, setPlayTrigger, setIsPlaying, gameData.elementi]);

  const handleSuspenseComplete = React.useCallback(() => {
    if (!isController) return;
    const suspenseSnap = activeSuspense;
    const wasError = suspenseSnap?.isError;
    setActiveSuspense(null);

    if (wasError) {
      // In caso di risposta non in lista: dopo la scalata rossa passa automaticamente alla squadra successiva
      advanceToNextTeam(suspenseSnap?.timestamp);
    }
  }, [isController, activeSuspense, setActiveSuspense, advanceToNextTeam]);

  const handleGiveSolution = React.useCallback(() => {
    setTimerEndAt(0);
    suppressNextAutoTimerRef.current = true;
    if (showSolution) {
      // Se la soluzione è già svelata, premere S o Invio torna alla lista senza far ripartire la musica!
      handleCloseSolution();
      return;
    }

    // Se la soluzione non è stata ancora assegnata in questa manche/slide, assegna i 5000pt alla squadra di turno
    if (!solutionAwarded) {
      const targetTeamIdx = getActiveTeamIdx();
      const solKey = `playstate_${slideId}_score_awarded_solution`;
      const alreadyAwardedOrBlocked = Boolean(localStorage.getItem(solKey));
      if (!alreadyAwardedOrBlocked) {
        if (isController) {
          localStorage.setItem(solKey, 'true');
          addScore(targetTeamIdx, 5000);
        }
        setSolutionNoPoints(false);
      }
      setSolutionAwarded(true);
    }

    // Ferma e silenzia all'istante e completamente tutti gli stems
    stopAndMuteAllStems();

    // Svela tutte le 7 risposte della lista
    const allRevealedObj: Record<number, boolean> = {};
    for (let i = 1; i <= 7; i++) {
      allRevealedObj[i] = true;
    }
    setRevealed(allRevealedObj);
    setIsPlaying(true);

    // Mostra la soluzione: l'effetto dedicato showSolution farà partire ESCLUSIVAMENTE la traccia finale
    setShowSolution(true);
  }, [showSolution, handleCloseSolution, solutionAwarded, getActiveTeamIdx, isController, slideId, addScore, setSolutionNoPoints, setSolutionAwarded, stopAndMuteAllStems, setRevealed, setIsPlaying, setShowSolution, setTimerEndAt]);

  // Svela la soluzione se nessuno la indovina, SENZA assegnare i 5.000 punti
  const handleRevealSolutionNoPoints = React.useCallback(() => {
    setTimerEndAt(0);
    suppressNextAutoTimerRef.current = true;
    if (effectiveStep < 2) {
      setStep(2);
    }
    if (showSolution) {
      handleCloseSolution();
      return;
    }
    if (isController) {
      const solKey = `playstate_${slideId}_score_awarded_solution`;
      localStorage.setItem(solKey, 'true');
    }
    if (!solutionAwarded) {
      setSolutionAwarded(true);
      setSolutionNoPoints(true);
    }
    stopAndMuteAllStems();
    const allRevealedObj: Record<number, boolean> = {};
    for (let i = 1; i <= 7; i++) {
      allRevealedObj[i] = true;
    }
    setRevealed(allRevealedObj);
    setIsPlaying(true);
    setShowSolution(true);
  }, [effectiveStep, setStep, showSolution, handleCloseSolution, isController, slideId, solutionAwarded, setSolutionAwarded, setSolutionNoPoints, stopAndMuteAllStems, setRevealed, setIsPlaying, setShowSolution, setTimerEndAt]);

  // Input da tastiera (1-7, S / Invio, M, T, E / X per Errore Risposta, C per Timer)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }

      const key = e.key;

      // Tasto \ (Backslash): avvia subito la scalata errata per la lista
      if (key === '\\' || e.code === 'Backquote' || e.code === 'IntlBackslash') {
        e.preventDefault();
        if (showError || activeSuspense) return;
        triggerErrorSuspense();
        return;
      }

      if (key >= '1' && key <= '7') {
        const numKey = Number(key);
        triggerRevealClue(numKey);
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        setStep(prev => Math.min(prev + 1, 2));
        return;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        setStep(prev => Math.max(prev - 1, 0));
        return;
      } else if (key.toLowerCase() === 's' && e.shiftKey) {
        e.preventDefault();
        handleRevealSolutionNoPoints();
      } else if (key.toLowerCase() === 's' || key === 'Enter') {
        if (effectiveStep < 2) {
          setStep(2);
        } else {
          handleGiveSolution();
        }
      } else if (key === 'Escape' || key === 'Backspace') {
        if (showSolution) {
          handleCloseSolution();
          return;
        }
      } else if (key.toLowerCase() === 'e' || key.toLowerCase() === 'x') {
        // Tasti E e X: mostrano la grande X rossa centrale a schermo (errore risposta tentata)
        triggerAnswerError();
      } else if (key.toLowerCase() === 'c') {
        // Tasto rapido C: avvia o arresta il timer 7s per rispondere alla lista
        if (timerDisplay > 0) {
          setTimerEndAt(0);
        } else {
          setTimerTotalSeconds(7);
          setTimerEndAt(Date.now() + 7000);
        }
      } else if (key.toLowerCase() === 't') {
        setShowTitle(true);
      } else if (key.toLowerCase() === 'm') {
        // Alterna Play / Pausa sincronizzato sia per gli stems che per la canzone finale
        setIsPlaying(prev => !prev);
      }
    };

    if (!interactive) return;
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [interactive, triggerRevealClue, triggerErrorSuspense, triggerAnswerError, showError, activeSuspense, showSolution, handleGiveSolution, handleRevealSolutionNoPoints, handleCloseSolution, setIsPlaying, setStep, effectiveStep, timerDisplay, setTimerTotalSeconds, setTimerEndAt, setShowTitle]);

  const rankingMarkers = [
    { value: 7, top: "34.070%" }, // Giallo (1 indizio)
    { value: 6, top: "48.500%" }, // Verde alto
    { value: 5, top: "56.000%" }, // Verde basso
    { value: 4, top: "68.000%" }, // Blu 1
    { value: 3, top: "75.000%" }, // Blu 2
    { value: 2, top: "82.000%" }, // Blu 3
    { value: 1, top: "89.000%" }  // Blu 4
  ];

  const currentSfondo = (gameData as any).sfondo || '/Icone/sfondi/sfondo_box2_cristalli.jpg';

  const activeTeamIdx = box2ActiveTeamIdx !== null ? (((box2ActiveTeamIdx % 3) + 3) % 3) : getActiveTeamIdx();
  const activeTeamName = teamNames[activeTeamIdx] || `SQUADRA ${activeTeamIdx + 1}`;
  const teamColorConfigs = [
    { text: 'text-red-400', border: 'border-red-500/80', bg: 'bg-red-950/90' },
    { text: 'text-blue-400', border: 'border-blue-500/80', bg: 'bg-blue-950/90' },
    { text: 'text-emerald-400', border: 'border-emerald-500/80', bg: 'bg-emerald-950/90' }
  ];
  const activeTeamColor = teamColorConfigs[activeTeamIdx] || teamColorConfigs[0];

  return (
    <div 
      className={`relative w-full min-h-screen ${currentSfondo ? 'bg-black' : 'bg-gradient-to-br from-neutral-950 to-neutral-900'} overflow-hidden flex items-center justify-center transition-transform duration-100 ${showError ? 'animate-shake' : ''}`}
      style={currentSfondo ? { backgroundImage: assetUrlCss(currentSfondo), backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' } : {}}
    >
      {/* Overlay di Errore Risposta Tentata (Flash Rosso + X Centrale) */}
      {showError && (
        <div className="absolute inset-0 z-[100] pointer-events-none flex items-center justify-center">
          <div className="absolute inset-0 animate-flash-red" />
          <svg 
            className="w-[45%] h-auto text-red-600 drop-shadow-[0_0_50px_rgba(220,38,38,0.9)] animate-error-x" 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            strokeWidth="4" 
            strokeLinecap="round" 
            strokeLinejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </div>
      )}

      {/* EFFETTI DI LUCE SULLO SFONDO (Decorativi) */}
      {!currentSfondo && (
        <>
          <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-blue-500/10 blur-[120px] rounded-full pointer-events-none" />
          <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-purple-500/10 blur-[120px] rounded-full pointer-events-none" />
        </>
      )}

      {/* Frame 16:9 scalato automaticamente sul viewport */}
      <div className="relative w-full max-w-[1920px] aspect-[16/9]">
        
        {/* Barra di controllo Step per il Relatore */}
        {isPresenter && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 whitespace-nowrap bg-slate-900/90 border border-slate-700/80 px-4 py-2 rounded-2xl shadow-2xl backdrop-blur-md">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 mr-1">
              Schermo Pubblico:
            </span>
            <button
              type="button"
              onClick={() => setStep(0)}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                effectiveStep === 0
                  ? 'bg-yellow-500 text-slate-950 shadow-md ring-2 ring-yellow-400/50'
                  : 'bg-slate-700/60 hover:bg-slate-700 text-slate-300'
              }`}
            >
              Step 0: Sfondo
            </button>
            <button
              type="button"
              onClick={() => setStep(1)}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                effectiveStep === 1
                  ? 'bg-yellow-500 text-slate-950 shadow-md ring-2 ring-yellow-400/50'
                  : 'bg-slate-700/60 hover:bg-slate-700 text-slate-300'
              }`}
            >
              Step 1: Canzone & Indizi
            </button>
            <button
              type="button"
              onClick={() => setStep(2)}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                effectiveStep === 2
                  ? 'bg-yellow-500 text-slate-950 shadow-md ring-2 ring-yellow-400/50'
                  : 'bg-slate-700/60 hover:bg-slate-700 text-slate-300'
              }`}
            >
              Step 2: Domanda & Risposte
            </button>
            <div className="h-4 w-[1px] bg-slate-700 mx-1" />
            <button
              type="button"
              onClick={() => {
                if (timerDisplay > 0) {
                  setTimerEndAt(0);
                } else {
                  setTimerTotalSeconds(7);
                  setTimerEndAt(Date.now() + 7000);
                }
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                timerDisplay > 0
                  ? 'bg-amber-500 text-slate-950 shadow-md ring-2 ring-amber-400/50 animate-pulse'
                  : 'bg-slate-700/60 hover:bg-slate-700 text-amber-300'
              }`}
              title="Tasto rapido [C]: Avvia o ferma il timer da 7s per dare una risposta della lista"
            >
              <span>⏱</span>
              <span>{timerDisplay > 0 ? `Timer: ${Math.ceil(timerDisplay)}s (Stop)` : 'Avvia Timer 7s [C]'}</span>
            </button>

            {/* Pulsante Errore Risposta Tentata (Grande X Rossa a schermo) */}
            <button
              type="button"
              onClick={triggerAnswerError}
              className="px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 bg-red-600 hover:bg-red-500 border border-red-400 text-white shadow-lg active:scale-95"
              title="Tasto rapido [E] o [X]: Mostra la grande X rossa centrale a schermo e passa il turno alla squadra successiva"
            >
              <span>❌</span>
              <span>Errata / Passa [X]</span>
            </button>

            {/* Pulsante Scalata Errata per la lista */}
            <button
              type="button"
              onClick={() => triggerErrorSuspense()}
              className="px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 border shadow-md active:scale-95 bg-red-950/80 hover:bg-red-900 border-red-500/60 text-red-300"
              title="Tasto rapido [ \ ]: Mostra l'animazione della scalinata tutta rossa e passa il turno alla squadra successiva"
            >
              <span>🪜</span>
              <span>Non in Lista [\]</span>
            </button>

            {/* Pulsante Svela Soluzione senza assegnare i 5.000 punti */}
            <button
              type="button"
              onClick={handleRevealSolutionNoPoints}
              className="px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 border shadow-md active:scale-95 bg-purple-950/85 hover:bg-purple-800 border-purple-400/60 text-purple-200"
              title="Tasto rapido [Shift+S]: Svela la soluzione se nessuno la indovina, senza assegnare i 5.000 punti"
            >
              <span>👁️</span>
              <span>Svela (0 pt) [Shift+S]</span>
            </button>
          </div>
        )}

        {/* Step 1+: Scritta CANZONE sopra la lista di indizi */}
        {effectiveStep >= 1 && (
          <div
            className="absolute left-[5.026%] top-[7.87%] w-[35.794%] h-[14.444%] bg-[#792ba6] border-[#0f2d54] flex items-center justify-center px-[2%] transition-all duration-700 shadow-[0_0_40px_rgba(121,43,166,0.6)] animate-in fade-in"
            style={{
              borderWidth: "clamp(4px, 0.5208vw, 10px)",
              borderRadius: "clamp(30px, 6.5vw, 124px)"
            }}
          >
            <h2 className="text-white font-black uppercase tracking-tight text-[clamp(16px,2vw,42px)] text-center leading-none">
              CANZONE
            </h2>
          </div>
        )}

        {/* Step 1+: Cronometro — Centrato perfettamente nel varco tra i due banner superiori */}
        {timerDisplay > 0 && !showSolution && effectiveStep >= 1 && (
          <div 
            onClick={() => { if (isPresenter) setTimerEndAt(0); }}
            className={`absolute left-[44.63%] top-[15.092%] -translate-x-1/2 -translate-y-1/2 z-40 animate-zoom-in select-none group ${isPresenter ? 'cursor-pointer' : 'pointer-events-none'}`}
            title={isPresenter ? 'Clicca per fermare il cronometro (oppure premi C)' : undefined}
          >
            <div className={`px-4 py-2.5 rounded-2xl backdrop-blur-xl flex flex-col items-center border-2 transition-all duration-300 group-hover:scale-105 active:scale-95 ${
              timerDisplay <= 2
                ? 'bg-red-950/95 border-red-500 shadow-[0_0_35px_rgba(239,68,68,0.8)] animate-pulse'
                : 'bg-slate-950/95 border-amber-400/80 shadow-[0_0_35px_rgba(251,191,36,0.6)]'
            }`}>
              <CountdownTimer seconds={timerDisplay} totalSeconds={timerTotalSeconds} />
              <div className="mt-1 flex flex-col items-center">
                <span className="text-[8px] font-black uppercase tracking-wider text-white/60">
                  {timerTotalSeconds >= 7 ? 'RISPOSTA' : 'TENTATIVO'}
                </span>
                <span className={`text-[10px] font-black uppercase tracking-wider ${activeTeamColor.text}`}>
                  {activeTeamName}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Step 1+: Riquadro sinistro (Frasi da svelare / Stems indizi) */}
        {effectiveStep >= 1 && (
          <div
            className="absolute left-[5.026%] top-[29.907%] w-[35.794%] h-[65.315%] border-[#8e3600] bg-black/40 backdrop-blur-md overflow-hidden flex-shrink-0 p-4 transition-all duration-700 animate-in fade-in"
            style={{ borderWidth: "clamp(6px, 1.0417vw, 20px)" }}
          >
            <div className="w-full h-full flex flex-col justify-around gap-2">
              {[...gameData.elementi].reverse().map((el: any) => {
                const isRevealed = revealAll || !!revealed[el.posizione];
                const iconPath = getInstrumentIcon(el.audio, el.testo, el.frase);
                return (
                  <div 
                    key={el.posizione}
                    className={`flex-1 flex items-center justify-between px-4 rounded-xl transition-all duration-700 ${getPhraseStyle(el.posizione, isRevealed)}`}
                    style={{ boxShadow: isRevealed ? "inset 0 0 20px rgba(255,255,255,0.2)" : "none" }}
                  >
                    <div className={`flex-1 min-w-0 h-full flex items-center transition-all duration-700 ${isRevealed ? 'opacity-100 scale-100' : 'opacity-0 scale-90'}`}>
                      <AutoFitText
                        text={isRevealed ? ((el as any).frase || el.testo || '') : ''}
                        maxFontSize={40}
                        minFontSize={16}
                        maxLines={2}
                        lineHeight={1.08}
                        fallbackWidth={490}
                        fallbackHeight={76}
                        align="left"
                        className="font-black tracking-tight"
                      />
                    </div>
                    {isRevealed && (
                      <div className="h-[85%] max-h-[76px] aspect-square flex items-center justify-center shrink-0 ml-3 transition-transform duration-300 hover:scale-110 drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)] animate-zoom-in">
                        <img
                          src={assetUrl(iconPath)}
                          alt="Strumento"
                          className="w-full h-full object-contain filter drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 2+: Pill superiore destra (Domanda Categoria - centrata sopra la lista) */}
        {effectiveStep >= 2 && (
          <div
            className={`absolute left-[48.438%] top-[7.87%] w-[42.5%] h-[14.444%] bg-[#792ba6] border-[#0f2d54] flex items-center justify-center px-[2%] transition-all duration-1000 ${showTitle || revealAll ? 'shadow-[0_0_40px_rgba(121,43,166,0.6)]' : ''} animate-in fade-in`}
            style={{
              borderWidth: "clamp(4px, 0.5208vw, 10px)",
              borderRadius: "clamp(30px, 6.5vw, 124px)"
            }}
          >
            <h1 className="text-white font-black uppercase tracking-tight text-[clamp(16px,2vw,42px)] text-center leading-none">
              {gameData.titolo}
            </h1>
          </div>
        )}

        {/* Step 2+: BOX BACKGROUNDS DESTRA & RISPOSTE A FORMA DI CRISTALLO */}
        {effectiveStep >= 2 && (
          <>
            {/* Box Yellow (7) - Cristallo Topazio */}
            <CrystalRankingBox
              tier="yellow"
              top="29.907%"
              height="12.685%"
              className="animate-in fade-in"
            />

            {/* Box Green (5, 6) - Cristallo Smeraldo */}
            <CrystalRankingBox
              tier="green"
              top="45.556%"
              height="17.87%"
              className="animate-in fade-in"
            />

            {/* Box Blue (1, 2, 3, 4) - Cristallo Zaffiro */}
            <CrystalRankingBox
              tier="blue"
              top="66.111%"
              height="29.111%"
              className="animate-in fade-in"
            />

            {/* TESTI INDIZI E CRISTALLI NUMERICI */}
            {rankingMarkers.map((marker) => {
              const el = gameData.elementi[marker.value - 1];
              const isRevealed = !!(revealed[marker.value] || revealAll);
              const markerTier = marker.value === 7 ? 'yellow' : marker.value >= 5 ? 'green' : 'blue';
              return (
                <React.Fragment key={marker.value}>
                  {/* Testo dell'indizio (Allineato e centrato esattamente al marker) */}
                  <div
                    onClick={(e) => {
                      if (e.shiftKey) {
                        triggerErrorSuspense();
                      } else {
                        triggerRevealClue(marker.value);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      triggerErrorSuspense();
                    }}
                    className={`absolute left-[53.073%] w-[33.229%] flex items-center justify-center px-[2%] transition-all ${
                      !isRevealed ? 'cursor-pointer hover:scale-[1.01]' : ''
                    }`}
                    style={{
                      top: `calc(${marker.top} - 0.724%)`,
                      height: "5.8%"
                    }}
                    title={!isRevealed ? "Click: Rivelazione esatta | Shift+Click o Tasto destro: Scalata errata" : undefined}
                  >
                    <AutoFitText
                      text={isRevealed ? (el?.testo || '') : ''}
                      maxFontSize={38}
                      minFontSize={16}
                      maxLines={2}
                      lineHeight={1.06}
                      fallbackWidth={612}
                      fallbackHeight={60}
                      align="center"
                      className={`font-black uppercase ${
                        marker.value <= 4
                          ? 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]'
                          : 'text-[#141414] drop-shadow-[0_1px_1px_rgba(255,255,255,0.6)]'
                      }`}
                    />
                  </div>

                  {/* Marker numerico a forma di cristallo a destra (1-7) */}
                  <CrystalNumberMarker
                    value={marker.value}
                    top={marker.top}
                    tier={markerTier}
                    isRevealed={isRevealed}
                    canClick={!isRevealed}
                    onClick={(e) => {
                      if (e.shiftKey) {
                        triggerErrorSuspense();
                      } else {
                        triggerRevealClue(marker.value);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      triggerErrorSuspense();
                    }}
                    title={!isRevealed ? "Click: Rivelazione esatta | Shift+Click o Tasto destro: Scalata errata" : undefined}
                  />
                </React.Fragment>
              );
            })}

            {/* Pulsante per riaprire la soluzione se chiusa e tutti gli elementi sono svelati */}
            {!showSolution && !revealAll && Object.values(revealed).filter(Boolean).length >= 7 && (
              <div className="absolute left-[5.052%] top-[82%] z-40">
                <button
                  type="button"
                  onClick={handleGiveSolution}
                  className="px-5 py-2.5 rounded-2xl bg-[#792ba6]/90 hover:bg-[#792ba6] text-white border-2 border-white/30 text-xs font-black uppercase tracking-wider shadow-[0_0_25px_rgba(121,43,166,0.6)] flex items-center gap-2 cursor-pointer transition-all active:scale-95"
                >
                  <span>🎵</span> Mostra Soluzione [S]
                </button>
              </div>
            )}

            {/* Solution Overlay */}
            <Solution 
              isVisible={showSolution || revealAll} 
              revealAll={revealAll}
              isPresenter={isPresenter}
              noPoints={solutionNoPoints}
              onClose={handleCloseSolution}
            />
          </>
        )}
      </div>

      {/* OVERLAY EFFETTO SUSPENCE A SCALA 3D (GIOCO 2 MUSICALE) */}
      <ClassificaStaircaseSuspenseOverlay
        activeSuspense={activeSuspense}
        allElements={(gameData.elementi || []).map((el: any) => ({
          posizione: el.posizione,
          testo: el.testo,
          audio: el.audio,
          icon: getInstrumentIcon(el.audio, el.testo, el.frase),
        }))}
        revealedState={revealed}
        categoryTitle={gameData.titolo || (gameData as any).categoria || 'CLASSIFICA MUSICALE'}
        sfondoUrl={currentSfondo}
        canPlayAudio={shouldPlayAudio}
        teamNames={teamNames}
        onRevealPoint={handleSuspenseReveal}
        onComplete={handleSuspenseComplete}
      />
    </div>
  );
};

export default ClassificaMusicaleBoard;

