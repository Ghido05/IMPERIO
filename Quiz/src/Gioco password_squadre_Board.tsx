import React, { useState, useEffect, useRef } from 'react';
import { useGameData } from './context/GameDataContext';
import { useScores } from './context/ScoreContext';
import { assetUrl, assetUrlCss } from './lib/assetUrl';
import { useSyncedState } from './hooks/useSyncedState';

import {
  getInitialPasswordGrid,
  getPasswordBox3StarterIdx,
  lockPasswordBox3StarterIdx,
  getPasswordTurnSequence,
  getShuffledPasswordSuggestions,
  PASSWORD_STARTER_LOCKED_KEY,
  type WordItem,
  type WordType
} from './lib/passwordUtils';
import { TempleWordSuspenseOverlay, type ActiveRevealData } from './components/TempleWordSuspenseOverlay';
import { templeSoundFX } from './lib/templeSoundFX';
import { useTimerTicking } from './lib/timerSoundFX';

type RankType = 1 | 2 | 3;
type BussolottiStatus = 'pending' | 'active' | 'done';

export interface BussolottiConfig {
  immagine_premio: string;
  immagine_premio_squadra1?: string;
  immagine_premio_squadra2?: string;
  immagine_premio_squadra3?: string;
  schede_2_posto?: ('bonus' | 'vuoto' | '2000')[];
  schede_3_posto?: ('bonus' | 'vuoto' | '2000' | '1000')[];
}

export const BussolottiOverlay: React.FC<{
  rank: RankType;
  teamNum: number;
  bussolottiConfig: BussolottiConfig;
  currentManche?: number;
  onComplete: () => void;
}> = ({ rank, teamNum, bussolottiConfig, currentManche = 0, onComplete }) => {
  const count = rank === 1 ? 1 : rank === 2 ? 3 : 5;
  const [selectedIndex, setSelectedIndex] = useSyncedState<number | null>(`password_bussolotti_${rank}_selected_idx`, null);
  const [showAll, setShowAll] = useSyncedState<boolean>(`password_bussolotti_${rank}_show_all`, false);
  const [awarded, setAwarded] = useSyncedState<boolean>(`password_bussolotti_${rank}_awarded`, false);
  const [teamNames, setTeamNames] = useState<string[]>(['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3']);

  const { awardBonusAndPoints } = useScores();

  useEffect(() => {
    const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed?.punteggi?.nomiSquadre) {
          setTeamNames(parsed.punteggi.nomiSquadre);
        }
      } catch {}
    }
  }, []);

  const getBonusSlotIdxForTeam = () => {
    const unifiedFallback =
      bussolottiConfig?.immagine_premio_squadra1 ||
      bussolottiConfig?.immagine_premio_squadra2 ||
      bussolottiConfig?.immagine_premio_squadra3 ||
      'dado';
    let key = '';
    if (teamNum === 1) key = bussolottiConfig?.immagine_premio_squadra1 || unifiedFallback;
    else if (teamNum === 2) key = bussolottiConfig?.immagine_premio_squadra2 || unifiedFallback;
    else key = bussolottiConfig?.immagine_premio_squadra3 || unifiedFallback;
    
    const s = key.toLowerCase().trim();
    if (s === 'dado' || s === '0') return 0;
    if (s === 'switch' || s === '1') return 1;
    if (s === 'arco' || s === '2') return 2;
    if (s === 'scudo' || s === '3') return 3;
    return 0;
  };

  const getBonusEmojiForTeam = (): string => {
    const slotIdx = getBonusSlotIdxForTeam();
    const emojis = ['🎲', '🔄', '🏹', '🛡️'];
    return emojis[slotIdx] || '🎁';
  };

  const getCardInfo = (i: number) => {
    if (rank === 1) {
      return { type: 'bonus_4000' as const, label: 'BONUS + 4000' };
    }
    if (rank === 2) {
      let cards = bussolottiConfig?.schede_2_posto;
      if (!cards || !Array.isArray(cards) || cards.length === 0) {
        const pos = (bussolottiConfig as any)?.posizione_premio_2_posto ?? 0;
        cards = ['vuoto', 'vuoto', 'vuoto'];
        cards[pos % 3] = 'bonus';
      }
      const type = cards[i] || 'vuoto';
      return { type, label: type === 'bonus' ? 'BONUS' : type === '2000' ? '+2000 PUNTI' : 'VUOTO' };
    }
    // rank === 3
    let cards = bussolottiConfig?.schede_3_posto;
    if (!cards || !Array.isArray(cards) || cards.length === 0) {
      const pos = (bussolottiConfig as any)?.posizione_premio_3_posto ?? 4;
      cards = ['vuoto', 'vuoto', 'vuoto', 'vuoto', 'bonus'];
      cards[pos % 5] = 'bonus';
    }
    const type = cards[i] || 'vuoto';
    return { type, label: type === 'bonus' ? 'BONUS' : type === '2000' ? '+2000 PUNTI' : type === '1000' ? '+1000 PUNTI' : 'VUOTO' };
  };

  const handleOpen = (i: number) => {
    const awardKey = `password_bussolotti_${rank}_awarded`;
    if (selectedIndex !== null || awarded || localStorage.getItem(awardKey) === 'true') return; // Solo una scelta consentita ed eseguita esattamente una volta
    
    setSelectedIndex(i);
    setAwarded(true);
    localStorage.setItem(awardKey, 'true');

    // Svela lo sfondo collegato alla manche non appena appare il punteggio del bussolotto
    localStorage.setItem(`password_bussolotto_score_revealed_m${currentManche}`, 'true');
    localStorage.setItem('password_bussolotto_score_revealed', 'true');
    window.dispatchEvent(new CustomEvent('local-storage-update', {
      detail: { key: 'password_bussolotto_score_revealed', value: 'true' }
    }));
    window.dispatchEvent(new StorageEvent('storage', {
      key: 'password_bussolotto_score_revealed',
      newValue: 'true'
    }));
    if ((window as any).electron?.broadcastState) {
      (window as any).electron.broadcastState({
        localStorageUpdate: { key: 'password_bussolotto_score_revealed', value: 'true' }
      });
      (window as any).electron.broadcastState({
        localStorageUpdate: { key: `password_bussolotto_score_revealed_m${currentManche}`, value: 'true' }
      });
    }
    
    const teamIdx = teamNum - 1;
    const card = getCardInfo(i);
    const targetBonusSlot = getBonusSlotIdxForTeam();

    if (card.type === 'bonus_4000') {
      awardBonusAndPoints(teamIdx, 4000, targetBonusSlot);
    } else if (card.type === 'bonus') {
      awardBonusAndPoints(teamIdx, 0, targetBonusSlot);
    } else if (card.type === '2000') {
      awardBonusAndPoints(teamIdx, 2000);
    } else if (card.type === '1000') {
      awardBonusAndPoints(teamIdx, 1000);
    }
  };

  useEffect(() => {
    if (selectedIndex !== null && rank !== 1 && !showAll) {
      const t = setTimeout(() => {
        setShowAll(true);
      }, 1500);
      return () => clearTimeout(t);
    }
  }, [selectedIndex, rank, showAll]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      const num = parseInt(e.key);
      if (!isNaN(num) && num >= 1 && num <= count) {
        if (selectedIndex === null) {
          handleOpen(num - 1);
        }
      } else if ((e.key === 'Enter' || e.key === ' ') && selectedIndex !== null && (showAll || rank === 1)) {
        onComplete();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedIndex, showAll, rank, count, onComplete]);

  const teamName = teamNames[teamNum - 1] || `SQUADRA ${teamNum}`;
  const teamColor = teamNum === 1 ? 'text-red-500' : teamNum === 2 ? 'text-blue-500' : 'text-green-500';

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm flex flex-col items-center justify-center z-50 animate-in fade-in duration-500 select-none">
      <h2 className="text-4xl font-black text-white mb-2 uppercase tracking-widest text-center">
        {rank === 1 ? "PREMIO GARANTITO" : rank === 2 ? "SCEGLI TRA 3 BUSSOLOTTI" : "SCEGLI TRA 5 BUSSOLOTTI"}
      </h2>
      <h3 className={`text-4xl font-black mb-16 ${teamColor} drop-shadow-lg`}>{teamName} - {rank}° POSTO</h3>

      <div className="flex flex-wrap justify-center gap-12">
        {Array.from({ length: count }).map((_, i) => {
          const isSelected = i === selectedIndex;
          const isOpened = isSelected || showAll;
          const card = getCardInfo(i);
          const isWinningChoice = isSelected && card.type !== 'vuoto';
          
          const borderClass = isWinningChoice
            ? 'border-green-400 shadow-[0_0_50px_rgba(74,222,128,0.8)] bg-green-900/30 ring-4 ring-green-400/50' 
            : isSelected
              ? 'border-red-400 shadow-[0_0_40px_rgba(248,113,113,0.6)] bg-red-950/40'
              : card.type !== 'vuoto' && showAll
                ? 'border-yellow-400/80 shadow-[0_0_35px_rgba(250,204,21,0.5)] bg-yellow-950/30'
                : 'border-white/30 shadow-[0_0_30px_rgba(255,255,255,0.1)] bg-gray-800/80';

          return (
            <div 
              key={i}
              onClick={() => { if (selectedIndex === null) handleOpen(i); }}
              className={`relative w-48 h-64 ${selectedIndex === null ? 'cursor-pointer hover:scale-105 active:scale-95' : ''} transition-all duration-500`}
              style={{ perspective: "1000px" }}
            >
              <div className={`relative w-full h-full transition-all duration-700 [transform-style:preserve-3d] ${isOpened ? '[transform:rotateY(180deg)]' : ''}`}>
                
                {/* PARTE FRONTALE */}
                <div className="absolute inset-0 [backface-visibility:hidden] [webkit-backface-visibility:hidden] bg-gradient-to-b from-gray-700 to-gray-900 border-4 border-white/20 rounded-2xl flex flex-col items-center justify-center shadow-2xl">
                  <div className="w-24 h-24 bg-white/5 rounded-full flex items-center justify-center border-2 border-white/10 mb-4">
                    <span className="text-6xl font-black text-white/20 italic">{i + 1}</span>
                  </div>
                </div>

                {/* PARTE POSTERIORE */}
                <div className={`absolute inset-0 [backface-visibility:hidden] [webkit-backface-visibility:hidden] [transform:rotateY(180deg)] rounded-2xl flex items-center justify-center overflow-hidden transition-all duration-500 border-4 ${borderClass}`}>
                  {card.type === 'bonus' || card.type === 'bonus_4000' ? (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-green-500/10 relative">
                       <span className="text-7xl animate-pulse">{getBonusEmojiForTeam()}</span>
                       {card.type === 'bonus_4000' ? (
                         <div className="absolute bottom-2 bg-yellow-500 text-slate-950 font-black text-[9px] px-2 py-0.5 rounded-full shadow-[0_0_15px_rgba(234,179,8,0.5)] whitespace-nowrap uppercase tracking-wider">
                           +4000 PUNTI & BONUS
                         </div>
                       ) : (
                         <div className="absolute bottom-2 bg-emerald-400 text-slate-950 font-black text-[9px] px-2 py-0.5 rounded-full shadow-[0_0_15px_rgba(52,211,153,0.5)] whitespace-nowrap uppercase tracking-wider">
                           BONUS OTTENUTO
                         </div>
                       )}
                    </div>
                  ) : card.type === '2000' || card.type === '1000' ? (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-yellow-500/10">
                      <span className="text-6xl mb-2">🏆</span>
                      <span className="text-3xl font-black text-yellow-400 drop-shadow-md tracking-tight">
                        {card.type === '2000' ? '+2.000' : '+1.000'}
                      </span>
                      <span className="text-xs text-slate-350 font-bold uppercase tracking-wider mt-1">Punti</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center opacity-40">
                      <svg className="w-20 h-20 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M6 18L18 6M6 6l18 18" />
                      </svg>
                      <span className="text-white font-bold mt-2 uppercase tracking-tighter text-sm">VUOTO</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {(selectedIndex !== null && (showAll || rank === 1)) && (
        <button
          onClick={onComplete}
          className="mt-20 px-10 py-4 bg-white/10 hover:bg-white/20 border border-white/20 rounded-full text-white font-bold tracking-widest transition-all uppercase animate-bounce shadow-[0_0_30px_rgba(255,255,255,0.1)] cursor-pointer"
        >
          Continua
        </button>
      )}
    </div>
  );
};

// Dummy line to match bounds

const PasswordBoard: React.FC<{ interactive?: boolean; revealAll?: boolean; isPresenter?: boolean }> = ({ interactive = true, revealAll = false, isPresenter }) => {
  const gameDataRaw = useGameData();
  const { scores } = useScores();
  if (!gameDataRaw) return <div className="text-white flex items-center justify-center w-full h-full">In attesa di dati...</div>;

  const [currentManche, setCurrentManche] = useState<number>(() => {
    const stored = localStorage.getItem('password_current_manche');
    return stored ? parseInt(stored, 10) : 0;
  });
  const [currentTeam, setCurrentTeam] = useState<number>(() => {
    const storedManche = localStorage.getItem('password_current_manche');
    const initialManche = storedManche && storedManche !== "null" ? parseInt(storedManche, 10) : 0;
    const storedTeam =
      localStorage.getItem(`password_current_team_m${initialManche}`) ||
      localStorage.getItem('password_current_team');
    if (storedTeam && storedTeam !== "null") {
      return parseInt(storedTeam, 10);
    }
    return getPasswordTurnSequence(initialManche, getPasswordBox3StarterIdx(scores))[0];
  });
  const [chosenSuggestion, setChosenSuggestion] = useState<string>(() => {
    const stored = localStorage.getItem('password_chosen_suggestion');
    return stored || "";
  });
  const [excludedTeams, setExcludedTeams] = useState<number[]>(() => {
    const stored = localStorage.getItem('password_excluded_teams');
    try {
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [winnersOrder, setWinnersOrder] = useState<number[]>(() => {
    const stored = localStorage.getItem('password_winners_order');
    try {
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [bussolottiStatus, setBussolottiStatus] = useState<Record<RankType, BussolottiStatus>>(() => {
    const stored = localStorage.getItem('password_bussolotti_status');
    try {
      return stored ? JSON.parse(stored) : { 1: 'pending', 2: 'pending', 3: 'pending' };
    } catch {
      return { 1: 'pending', 2: 'pending', 3: 'pending' };
    }
  });
  const [activeBussolottiRank, setActiveBussolottiRank] = useState<RankType | null>(() => {
    const stored = localStorage.getItem('password_active_bussolotti');
    try {
      return stored && stored !== "null" ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });
  const [grid, setGrid] = useState<WordItem[]>([]);
  const [gameOver] = useState<string | null>(null);
  const [activeReveal, setActiveReveal] = useState<ActiveRevealData | null>(() => {
    const stored = localStorage.getItem('password_active_reveal');
    try {
      return stored && stored !== "null" ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  const manches = gameDataRaw.manches;
  const gameData = manches[currentManche] || manches[0];

  const shuffledSuggestions = React.useMemo(() => {
    const rawSuggerimenti = (gameData as any)?.suggerimenti;
    const legacySuggerimenti = (gameData as any)?.suggerimenti_turni
      ? (gameData as any).suggerimenti_turni.flat(2)
      : [];
    const suggestionsSource: string[] =
      Array.isArray(rawSuggerimenti) && rawSuggerimenti.some(Boolean)
        ? rawSuggerimenti
        : legacySuggerimenti;
    return getShuffledPasswordSuggestions(suggestionsSource, currentManche);
  }, [gameData, currentManche]);
  const leftSuggestions = shuffledSuggestions.slice(0, 7);
  const rightSuggestions = shuffledSuggestions.slice(7, 14);
  const showSideSuggestions = (revealAll ? 3 : 0) >= 3;

  const [audioPlaying, setAudioPlaying] = useSyncedState<boolean>('playstate_password_squadre_audio_playing', false);
  const [presentationStep, setPresentationStep] = useSyncedState<number>(
    `playstate_password_step_m${currentManche}`,
    revealAll ? 3 : 0
  );
  const effectiveStep = revealAll ? 3 : presentationStep;
  const showSuggestionsColumns = showSideSuggestions || effectiveStep >= 3;


  // Cronometro da 10 secondi (uguale a quello di Box 4) dopo che è apparsa la parola suggerimento
  const [suggestionTimerEndAt, setSuggestionTimerEndAt] = useSyncedState<number>('password_suggestion_timer_end', 0);
  const [timerDisplay, setTimerDisplay] = useState(0);
  const prevTimerDisplayRef = useRef(0);
  const gongPlayedForRef = useRef<number>(0);

  // Cronometro da 10 secondi per il prescelto che deve scegliere la parola indizio (gong gestito da PasswordPresceltiBoard)
  const [presceltoTimerEndAt] = useSyncedState<number>('password_prescelto_timer_end', 0);
  const [presceltoTimerDisplay, setPresceltoTimerDisplay] = useState(0);

  const shouldPlayAudio = React.useMemo(() => {
    if (!interactive) return false;
    const mode = new URLSearchParams(window.location.search).get('mode');
    const isSandbox = new URLSearchParams(window.location.search).get('sandbox') === 'true';
    if (
      mode === 'games' ||
      mode === 'scores' ||
      mode === 'ipad' ||
      mode === 'broadcast' ||
      mode === 'broadcast-hud' ||
      mode === 'obs-remote'
    ) {
      return false;
    }
    return isPresenter || mode === 'presenter' || isSandbox || !mode;
  }, [interactive, isPresenter]);

  useEffect(() => {
    if (!suggestionTimerEndAt) {
      setTimerDisplay(0);
      return;
    }
    const tick = () => {
      setTimerDisplay(Math.max(0, (suggestionTimerEndAt - Date.now()) / 1000));
    };
    tick();
    const id = setInterval(tick, 50);
    return () => clearInterval(id);
  }, [suggestionTimerEndAt]);

  useEffect(() => {
    if (suggestionTimerEndAt > 0 && prevTimerDisplayRef.current > 0 && timerDisplay <= 0 && gongPlayedForRef.current !== suggestionTimerEndAt) {
      gongPlayedForRef.current = suggestionTimerEndAt;
      if (shouldPlayAudio) {
        templeSoundFX.playSuggestionGong();
      }
    }
    prevTimerDisplayRef.current = timerDisplay;
  }, [timerDisplay, suggestionTimerEndAt, shouldPlayAudio]);

  useEffect(() => {
    if (!presceltoTimerEndAt) {
      setPresceltoTimerDisplay(0);
      return;
    }
    const tick = () => {
      setPresceltoTimerDisplay(Math.max(0, (presceltoTimerEndAt - Date.now()) / 1000));
    };
    tick();
    const id = setInterval(tick, 50);
    return () => clearInterval(id);
  }, [presceltoTimerEndAt]);

  const timerRadius = 54;
  const timerCircumference = 2 * Math.PI * timerRadius;
  const timerProgress = suggestionTimerEndAt > 0 ? timerDisplay / 10 : 0;
  const timerStrokeOffset = timerCircumference * (1 - timerProgress);
  const showSuggestionTimer = effectiveStep >= 2 && suggestionTimerEndAt > 0 && timerDisplay > 0;

  const presceltoTimerProgress = presceltoTimerEndAt > 0 ? Math.min(1, Math.max(0, presceltoTimerDisplay / 10)) : 0;
  const presceltoTimerStrokeOffset = timerCircumference * (1 - presceltoTimerProgress);
  const showPresceltoTimer =
    effectiveStep >= 2 &&
    !chosenSuggestion &&
    !showSuggestionTimer &&
    presceltoTimerEndAt > 0 &&
    presceltoTimerDisplay > 0;

  useTimerTicking(showSuggestionTimer || showPresceltoTimer, shouldPlayAudio);

  const sfondoSpiegazione = (gameDataRaw as any)?.sfondoSpiegazione ||
    (() => {
      try {
        const raw = localStorage.getItem('imperio_quiz_setup_config_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.gioco3?.sfondoSpiegazione) return parsed.gioco3.sfondoSpiegazione;
        }
      } catch {}
      return '/Icone/sfondi/sfondo_box3_forzieri.jpg';
    })();

  const musicaIntro = (gameData as any).musicaIntro;

  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setAudioPlaying(false);
  }, [currentManche]);

  // Gestione automatica avvio/stop musica in base allo step
  useEffect(() => {
    if (presentationStep === 1) {
      if (musicaIntro) {
        setAudioPlaying(true);
      }
    } else {
      setAudioPlaying(false);
    }
  }, [presentationStep, musicaIntro, setAudioPlaying]);

  useEffect(() => {
    if (!shouldPlayAudio) return;

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }

    if (musicaIntro) {
      const audio = new Audio(assetUrl(musicaIntro));
      audio.loop = false;
      audio.onended = () => {
        setAudioPlaying(false);
      };
      audioRef.current = audio;
      if (audioPlaying) {
        audio.play().catch(err => console.error("Error playing intro music:", err));
      }
    }

    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [musicaIntro, currentManche, shouldPlayAudio]);

  useEffect(() => {
    if (!shouldPlayAudio || !audioRef.current) return;

    if (audioPlaying) {
      audioRef.current.play().catch(err => {
        console.error("Error playing intro music:", err);
        setAudioPlaying(false);
      });
    } else {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }, [audioPlaying, shouldPlayAudio]);

  useEffect(() => {
    if (!interactive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        setPresentationStep(prev => Math.min(prev + 1, 3));
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        setPresentationStep(prev => Math.max(prev - 1, 0));
      } else if (activeBussolottiRank === null && (e.key === '0' || e.key === '1' || e.key === '2' || e.key === '3')) {
        setPresentationStep(parseInt(e.key, 10));
      } else if (e.key.toLowerCase() === 'm') {
        if (musicaIntro) {
          setAudioPlaying(prev => !prev);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [interactive, musicaIntro, activeBussolottiRank, setPresentationStep, setAudioPlaying]);

  useEffect(() => {
    const handleStorage = () => {
      const manche = localStorage.getItem('password_current_manche');
      const mancheIdx = (manche && manche !== "null") ? parseInt(manche, 10) : 0;
      setCurrentManche(mancheIdx);

      const team = localStorage.getItem(`password_current_team_m${mancheIdx}`) || localStorage.getItem('password_current_team');
      if (team && team !== "null") {
        setCurrentTeam(parseInt(team, 10));
      } else {
        setCurrentTeam(getPasswordTurnSequence(mancheIdx)[0]);
      }

      const sugg = localStorage.getItem('password_chosen_suggestion') || "";
      setChosenSuggestion(sugg);

      const gridState = localStorage.getItem(`password_grid_state_m${mancheIdx}`) || localStorage.getItem('password_grid_state');
      if (gridState && gridState !== "null") {
        try {
          setGrid(JSON.parse(gridState));
        } catch {}
      }

      const excluded = localStorage.getItem(`password_excluded_teams_m${mancheIdx}`) || localStorage.getItem('password_excluded_teams');
      if (excluded && excluded !== "null") {
        try {
          setExcludedTeams(JSON.parse(excluded));
        } catch {}
      } else {
        setExcludedTeams([]);
      }

      const winners = localStorage.getItem(`password_winners_order_m${mancheIdx}`) || localStorage.getItem('password_winners_order');
      if (winners && winners !== "null") {
        try {
          setWinnersOrder(JSON.parse(winners));
        } catch {}
      } else {
        setWinnersOrder([]);
      }
      
      const bStatus = localStorage.getItem('password_bussolotti_status') || localStorage.getItem(`password_bussolotti_status_m${mancheIdx}`);
      if (bStatus && bStatus !== "null") {
        try {
          setBussolottiStatus(JSON.parse(bStatus));
        } catch {}
      } else {
        setBussolottiStatus({ 1: 'pending', 2: 'pending', 3: 'pending' });
      }

      const bActive = localStorage.getItem('password_active_bussolotti') || localStorage.getItem(`password_active_bussolotti_m${mancheIdx}`);
      if (bActive !== null && bActive !== "null") {
        try {
          setActiveBussolottiRank(JSON.parse(bActive));
        } catch {}
      } else {
        setActiveBussolottiRank(null);
      }

      const activeRev = localStorage.getItem('password_active_reveal');
      if (activeRev && activeRev !== "null") {
        try {
          setActiveReveal(JSON.parse(activeRev));
        } catch {
          setActiveReveal(null);
        }
      } else {
        setActiveReveal(null);
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('local-storage-update', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('local-storage-update', handleStorage);
    };
  }, []);

  useEffect(() => {
    // Gestione Bussolotti per Manche
    const storedBussolottiManche = localStorage.getItem('password_bussolotti_manche');
    if (storedBussolottiManche !== currentManche.toString()) {
      const savedBStatus = localStorage.getItem(`password_bussolotti_status_m${currentManche}`);
      const initialBussolotti = savedBStatus ? JSON.parse(savedBStatus) : { 1: 'pending' as BussolottiStatus, 2: 'pending' as BussolottiStatus, 3: 'pending' as BussolottiStatus };
      setBussolottiStatus(initialBussolotti);
      setActiveBussolottiRank(null);
      localStorage.setItem(`password_bussolotti_status_m${currentManche}`, JSON.stringify(initialBussolotti));
      localStorage.setItem('password_bussolotti_status', JSON.stringify(initialBussolotti));
      localStorage.setItem(`password_active_bussolotti_m${currentManche}`, JSON.stringify(null));
      localStorage.setItem('password_active_bussolotti', JSON.stringify(null));
      localStorage.setItem('password_bussolotti_manche', currentManche.toString());

      for (let r = 1; r <= 3; r++) {
        localStorage.removeItem(`password_bussolotti_${r}_selected_idx`);
        localStorage.removeItem(`password_bussolotti_${r}_show_all`);
        localStorage.removeItem(`password_bussolotti_${r}_awarded`);
      }
    }

    // Inizializzazione Griglia Parole deterministica per questa manche
    const storedMancheGrid = localStorage.getItem(`password_grid_state_m${currentManche}`);
    if (storedMancheGrid && storedMancheGrid !== "null") {
      try {
        const parsed = JSON.parse(storedMancheGrid);
        setGrid(parsed);
        localStorage.setItem('password_grid_state', storedMancheGrid);
      } catch {
        const initial = getInitialPasswordGrid(gameData, currentManche);
        setGrid(initial);
        localStorage.setItem(`password_grid_state_m${currentManche}`, JSON.stringify(initial));
        localStorage.setItem('password_grid_state', JSON.stringify(initial));
      }
    } else {
      const initial = getInitialPasswordGrid(gameData, currentManche);
      setGrid(initial);
      localStorage.setItem(`password_grid_state_m${currentManche}`, JSON.stringify(initial));
      localStorage.setItem('password_grid_state', JSON.stringify(initial));
    }
  }, [currentManche, gameData]);

  useEffect(() => {
    const isLocked = localStorage.getItem(PASSWORD_STARTER_LOCKED_KEY) === 'true';
    if (!isLocked && !localStorage.getItem(`password_current_team_m${currentManche}`)) {
      const nextStarter = getPasswordBox3StarterIdx(scores, false);
      const expectedFirstTeam = getPasswordTurnSequence(currentManche, nextStarter)[0];
      setCurrentTeam(expectedFirstTeam);
    }
  }, [scores, currentManche]);

  const handleWordClick = (index: number) => {
    if (gameOver || grid[index]?.guessed || excludedTeams.includes(currentTeam) || activeReveal !== null) return;

    const clickedWord = grid[index];
    if (!clickedWord) return;

    lockPasswordBox3StarterIdx(scores);
    if (!localStorage.getItem(`password_current_team_m${currentManche}`)) {
      localStorage.setItem(`password_current_team_m${currentManche}`, currentTeam.toString());
      localStorage.setItem('password_current_team', currentTeam.toString());
    }

    const revealData: ActiveRevealData = {
      index,
      word: clickedWord.word,
      type: clickedWord.type,
      team: currentTeam,
      timestamp: Date.now()
    };

    setSuggestionTimerEndAt(0);
    localStorage.setItem('password_suggestion_timer_end', '0');
    localStorage.setItem(`password_suggestion_timer_end_m${currentManche}`, '0');

    setActiveReveal(revealData);
    localStorage.setItem('password_active_reveal', JSON.stringify(revealData));
    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('local-storage-update', {
      detail: { key: 'password_active_reveal', value: JSON.stringify(revealData) }
    }));
  };

  const handleSuspenseComplete = () => {
    if (!activeReveal) return;

    const index = activeReveal.index;
    const newGrid = [...grid];
    const clickedWord = { ...newGrid[index] };
    clickedWord.guessed = true;
    clickedWord.guessedBy = activeReveal.team;
    newGrid[index] = clickedWord;
    setGrid(newGrid);

    let newExcluded = [...excludedTeams];
    if (clickedWord.type === 'bomb') {
      if (!newExcluded.includes(activeReveal.team)) {
        newExcluded.push(activeReveal.team);
        setExcludedTeams(newExcluded);
        localStorage.setItem(`password_excluded_teams_m${currentManche}`, JSON.stringify(newExcluded));
        localStorage.setItem('password_excluded_teams', JSON.stringify(newExcluded));
      }
    }

    // Controlla vincitori
    const teams = ['team1', 'team2', 'team3'];
    const newWinners = [...winnersOrder];
    let winnersChanged = false;

    teams.forEach((t, i) => {
      const teamNum = i + 1;
      const teamWords = newGrid.filter(w => w.type === t);
      if (teamWords.every(w => w.guessed) && !newWinners.includes(teamNum) && !newExcluded.includes(teamNum)) {
        newWinners.push(teamNum);
        winnersChanged = true;
      }
    });

    if (winnersChanged) {
      setWinnersOrder(newWinners);
      localStorage.setItem(`password_winners_order_m${currentManche}`, JSON.stringify(newWinners));
      localStorage.setItem('password_winners_order', JSON.stringify(newWinners));
    }

    localStorage.setItem(`password_grid_state_m${currentManche}`, JSON.stringify(newGrid));
    localStorage.setItem('password_grid_state', JSON.stringify(newGrid));

    localStorage.removeItem('password_active_reveal');
    setActiveReveal(null);

    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('local-storage-update', {
      detail: { key: 'password_grid_state', value: JSON.stringify(newGrid) }
    }));
  };

  const getTeamWords = (teamType: WordType) => {
    return grid.filter(w => w.guessed && w.type === teamType);
  };

  const getTeamForRank = (rank: RankType): number | null => {
    const allTeams = [1, 2, 3];

    // Caso 1: 2 o più squadre hanno preso la bomba (o tutte e 3)
    if (excludedTeams.length >= 2) {
      if (rank === 1) {
        if (winnersOrder.length > 0) return winnersOrder[0];
        const survivor = allTeams.find(t => !excludedTeams.includes(t));
        return survivor || null;
      }
      if (rank === 2) {
        return excludedTeams[1] || null;
      }
      if (rank === 3) {
        return excludedTeams[0] || null;
      }
    }

    // Caso 2: 1 squadra ha preso la bomba
    if (excludedTeams.length === 1) {
      const bombTeam = excludedTeams[0];
      if (rank === 3) {
        return bombTeam;
      }
      if (rank === 1) {
        return winnersOrder[0] || null;
      }
      if (rank === 2) {
        if (winnersOrder[1]) return winnersOrder[1];
        if (winnersOrder[0]) {
          const remaining = allTeams.find(t => t !== winnersOrder[0] && t !== bombTeam);
          return remaining || null;
        }
        return null;
      }
    }

    // Caso 3: Nessuna squadra ha preso la bomba (completamento parole standard)
    if (rank === 1) return winnersOrder[0] || null;
    if (rank === 2) return winnersOrder[1] || null;
    if (rank === 3) {
      if (winnersOrder[2]) return winnersOrder[2];
      if (winnersOrder.length >= 2) {
        const remaining = allTeams.find(t => !winnersOrder.includes(t));
        return remaining || null;
      }
      return null;
    }

    return null;
  };

  const getTeamRank = (teamNum: number): RankType | null => {
    if (getTeamForRank(1) === teamNum) return 1;
    if (getTeamForRank(2) === teamNum) return 2;
    if (getTeamForRank(3) === teamNum) return 3;
    return null;
  };

  const getMedal = (teamNum: number) => {
    const rank = getTeamRank(teamNum);
    if (rank === 1) return "🥇";
    if (rank === 2) return "🥈";
    if (rank === 3) return "🥉";
    return null;
  };

  // Logica progressione bussolotti
  useEffect(() => {
    if (winnersOrder.length === 0 && excludedTeams.length === 0) return;

    let newStatus = { ...bussolottiStatus };
    let newActiveRank = activeBussolottiRank;
    let shouldUpdate = false;

    // Rank 1 si attiva se c'è almeno una squadra vincitrice o 2 squadre colpite da bomba
    const canStartRank1 = winnersOrder.length > 0 || excludedTeams.length >= 2;
    if (canStartRank1 && newStatus[1] === 'pending') {
      newStatus[1] = 'active';
      newActiveRank = 1;
      shouldUpdate = true;
    }

    const isMancheOver = (winnersOrder.length >= 2) || (winnersOrder.length >= 1 && excludedTeams.length > 0) || (excludedTeams.length >= 2);

    if (isMancheOver) {
      if (newStatus[1] === 'done' && newStatus[2] === 'pending' && newActiveRank !== 2) {
        newStatus[2] = 'active';
        newActiveRank = 2;
        shouldUpdate = true;
      } else if (newStatus[2] === 'done' && newStatus[3] === 'pending' && newActiveRank !== 3) {
        newStatus[3] = 'active';
        newActiveRank = 3;
        shouldUpdate = true;
      } else if (newStatus[3] === 'done' && newActiveRank !== null) {
        newActiveRank = null;
        shouldUpdate = true;
      }
    }

    if (shouldUpdate) {
      if (newActiveRank === 1 && bussolottiStatus[1] === 'pending') {
        const timer = setTimeout(() => {
          setBussolottiStatus(newStatus);
          setActiveBussolottiRank(newActiveRank);
          localStorage.setItem(`password_bussolotti_status_m${currentManche}`, JSON.stringify(newStatus));
          localStorage.setItem('password_bussolotti_status', JSON.stringify(newStatus));
          localStorage.setItem(`password_active_bussolotti_m${currentManche}`, JSON.stringify(newActiveRank));
          localStorage.setItem('password_active_bussolotti', JSON.stringify(newActiveRank));
          window.dispatchEvent(new Event('storage'));
          window.dispatchEvent(new CustomEvent('local-storage-update', {
            detail: { key: 'password_bussolotti_status', value: JSON.stringify(newStatus) }
          }));
        }, 1500); // Ritardo per mostrare la medaglia prima del bussolotto
        return () => clearTimeout(timer);
      } else {
        setBussolottiStatus(newStatus);
        setActiveBussolottiRank(newActiveRank);
        localStorage.setItem(`password_bussolotti_status_m${currentManche}`, JSON.stringify(newStatus));
        localStorage.setItem('password_bussolotti_status', JSON.stringify(newStatus));
        localStorage.setItem(`password_active_bussolotti_m${currentManche}`, JSON.stringify(newActiveRank));
        localStorage.setItem('password_active_bussolotti', JSON.stringify(newActiveRank));
        window.dispatchEvent(new Event('storage'));
        window.dispatchEvent(new CustomEvent('local-storage-update', {
          detail: { key: 'password_bussolotti_status', value: JSON.stringify(newStatus) }
        }));
      }
    }
  }, [winnersOrder.length, excludedTeams.length, bussolottiStatus, activeBussolottiRank, currentManche]);

  const handleBussolottiComplete = () => {
    if (activeBussolottiRank) {
      const finishedRank = activeBussolottiRank;
      const newStatus = { ...bussolottiStatus, [finishedRank]: 'done' as BussolottiStatus };
      
      const isMancheOver = (winnersOrder.length >= 2) || (winnersOrder.length >= 1 && excludedTeams.length > 0) || (excludedTeams.length >= 2);

      let nextActiveRank: RankType | null = null;
      if (isMancheOver) {
        if (finishedRank === 1 && newStatus[2] === 'pending') {
          newStatus[2] = 'active';
          nextActiveRank = 2;
        } else if (finishedRank === 2 && newStatus[3] === 'pending') {
          newStatus[3] = 'active';
          nextActiveRank = 3;
        }
      }

      setBussolottiStatus(newStatus);
      setActiveBussolottiRank(nextActiveRank);

      localStorage.setItem(`password_bussolotti_status_m${currentManche}`, JSON.stringify(newStatus));
      localStorage.setItem('password_bussolotti_status', JSON.stringify(newStatus));
      localStorage.setItem(`password_active_bussolotti_m${currentManche}`, JSON.stringify(nextActiveRank));
      localStorage.setItem('password_active_bussolotti', JSON.stringify(nextActiveRank));

      localStorage.removeItem(`password_bussolotti_${finishedRank}_selected_idx`);
      localStorage.removeItem(`password_bussolotti_${finishedRank}_show_all`);
      localStorage.removeItem(`password_bussolotti_${finishedRank}_awarded`);

      if (nextActiveRank) {
        localStorage.removeItem(`password_bussolotti_${nextActiveRank}_selected_idx`);
        localStorage.removeItem(`password_bussolotti_${nextActiveRank}_show_all`);
        localStorage.removeItem(`password_bussolotti_${nextActiveRank}_awarded`);
      }

      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('local-storage-update', {
        detail: { key: 'password_bussolotti_status', value: JSON.stringify(newStatus) }
      }));
    }
  };

  const [boardTeamNames, setBoardTeamNames] = useState<string[]>(['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3']);

  useEffect(() => {
    const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed?.punteggi?.nomiSquadre) {
          setBoardTeamNames(parsed.punteggi.nomiSquadre);
        }
      } catch {}
    }
  }, []);

  return (
    <div className="relative w-full min-h-screen bg-neutral-900 text-white flex flex-col items-center justify-center font-sans select-none overflow-hidden">
      {/* Sfondo base scuro */}
      <div className="absolute top-0 left-0 w-full h-full bg-[radial-gradient(circle_at_50%_50%,rgba(50,50,50,1)_0%,rgba(10,10,10,1)_100%)] z-0" />
      
      {/* LIVELLO 1: Immagine di sfondo generale dei forzieri ("sfondo_box3_forzieri.jpg") */}
      <div 
        className="absolute top-0 left-0 w-full h-full z-0 pointer-events-none opacity-80"
        style={{
          backgroundImage: assetUrlCss(sfondoSpiegazione),
          backgroundSize: 'cover',
          backgroundPosition: 'center'
        }}
      />

      {/* LIVELLO 2: Immagine di sfondo propria della manche al 90% dello schermo con i bordi sfumati (appare dopo che è apparsa l'immagine allo step 1) */}
      {gameData.sfondo && (
        <div 
          className={`absolute inset-[5%] z-[1] flex items-center justify-center transition-all duration-1000 ease-in-out pointer-events-none ${
            effectiveStep >= 2 ? 'opacity-90 scale-100' : 'opacity-0 scale-95'
          }`}
        >
          <div 
            className="w-full h-full bg-center bg-cover bg-no-repeat rounded-3xl shadow-2xl"
            style={{
              backgroundImage: assetUrlCss(gameData.sfondo),
              WebkitMaskImage: 'radial-gradient(ellipse 92% 88% at 50% 50%, rgba(0,0,0,1) 45%, rgba(0,0,0,0.85) 65%, rgba(0,0,0,0) 98%)',
              maskImage: 'radial-gradient(ellipse 92% 88% at 50% 50%, rgba(0,0,0,1) 45%, rgba(0,0,0,0.85) 65%, rgba(0,0,0,0) 98%)',
            }}
          />
        </div>
      )}
      
      {activeBussolottiRank !== null && getTeamForRank(activeBussolottiRank) && (
        <BussolottiOverlay 
          key={`bussolotti-${activeBussolottiRank}-${currentManche}`}
          rank={activeBussolottiRank} 
          teamNum={getTeamForRank(activeBussolottiRank)!} 
          bussolottiConfig={gameData.bussolotti}
          currentManche={currentManche}
          onComplete={handleBussolottiComplete} 
        />
      )}

      {/* OVERLAY SUSPENSE & MATTONELLA DEL TEMPIO */}
      <TempleWordSuspenseOverlay
        activeReveal={activeReveal}
        teamNames={boardTeamNames}
        canPlayAudio={shouldPlayAudio}
        sfondoUrl={sfondoSpiegazione}
        onComplete={handleSuspenseComplete}
      />

      {/* STEP 0: Solo sfondo del gioco (quello della spiegazione) e titolo */}
      <div 
        className={`absolute inset-0 z-10 flex flex-col items-center justify-center text-center p-8 transition-all duration-700 ease-in-out ${
          effectiveStep === 0 
            ? 'opacity-100 scale-100 pointer-events-auto' 
            : 'opacity-0 scale-95 pointer-events-none'
        }`}
      >
        <div className="mb-4 inline-flex items-center gap-2 px-6 py-2 rounded-full bg-yellow-500/10 border border-yellow-500/30 text-yellow-400 font-black text-sm uppercase tracking-widest shadow-lg">
          <span>⚔️</span> GIOCO 3 — BOX 3
        </div>
        <h1 className="text-7xl md:text-9xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-white via-slate-100 to-gray-400 drop-shadow-2xl mb-4 font-serif">
          PASSWORD
        </h1>
        <p className="text-2xl md:text-4xl font-black text-amber-400 uppercase tracking-widest drop-shadow-lg font-serif">
          MANCHE {currentManche + 1}
        </p>
      </div>

      {/* STEP 1: Canzone con immagine centrale */}
      <div 
        className={`absolute inset-0 z-10 flex flex-col items-center justify-center p-8 transition-all duration-700 ease-in-out ${
          effectiveStep === 1 
            ? 'opacity-100 scale-100 pointer-events-auto' 
            : effectiveStep === 0
              ? 'opacity-0 scale-95 pointer-events-none'
              : 'opacity-0 scale-125 blur-sm pointer-events-none'
        }`}
      >
        <div className="flex flex-col items-center mb-6">
          <h1 className="text-4xl md:text-5xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-b from-white to-gray-400 drop-shadow-lg font-serif">
            PASSWORD
          </h1>
          <p className="text-lg md:text-xl font-bold text-yellow-400 uppercase tracking-widest mt-1 font-serif">
            MANCHE {currentManche + 1}
          </p>
        </div>

        {gameData.sfondo ? (
          <div className="relative rounded-2xl overflow-hidden border-4 border-yellow-500/60 shadow-[0_0_60px_rgba(234,179,8,0.35)] max-w-4xl max-h-[60vh] flex items-center justify-center bg-black/60 p-2">
            <img
              src={assetUrl(gameData.sfondo)}
              alt={`Tema Manche ${currentManche + 1}`}
              className="max-h-[56vh] max-w-full rounded-xl object-contain shadow-2xl"
            />
          </div>
        ) : (
          <div className="relative rounded-2xl overflow-hidden border-4 border-yellow-500/40 shadow-[0_0_50px_rgba(234,179,8,0.25)] w-[640px] h-[360px] flex flex-col items-center justify-center bg-black/60 p-6 text-center backdrop-blur-md">
            <div className="text-6xl mb-4 animate-pulse">🔑</div>
            <h2 className="text-3xl font-black font-serif text-amber-300 uppercase tracking-widest mb-2">
              MANCHE {currentManche + 1}
            </h2>
            <p className="text-base text-stone-300 font-serif max-w-md">
              Ascolta il brano musicale e preparati a scoprire le parole segrete nel pavimento del tempio!
            </p>
          </div>
        )}
      </div>

      {/* STEP 2 & 3: Pavimento del Tempio (Mattonelle delle Parole), Altare Suggerimento e 14 Suggerimenti ai lati */}
      <div 
        className={`absolute inset-0 z-10 flex flex-col items-center justify-center p-4 lg:p-6 transition-all duration-700 ease-out ${
          effectiveStep >= 2 
            ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto' 
            : 'opacity-0 scale-95 translate-y-8 pointer-events-none'
        }`}
      >
        {/* COLONNA SINISTRA: 7 Parole Suggerimento fissate all'estremo sinistro dello schermo (Step 3, ordine casuale) */}
        {leftSuggestions.length > 0 && (
          <div
            className={`absolute left-3 xl:left-5 2xl:left-7 bottom-6 xl:bottom-10 2xl:bottom-16 z-20 flex flex-col gap-2.5 w-40 xl:w-48 2xl:w-60 transition-all duration-700 ease-out ${
              showSuggestionsColumns
                ? 'opacity-100 translate-x-0 pointer-events-auto'
                : 'opacity-0 -translate-x-10 pointer-events-none'
            }`}
            aria-hidden={!showSuggestionsColumns}
          >
            <div className="text-center text-[10px] font-serif font-black uppercase tracking-[0.22em] text-amber-400/80 mb-0.5">
              ✦ Indizi ✦
            </div>
            {leftSuggestions.map((sugg, idx) => {
              const isChosen =
                Boolean(chosenSuggestion) &&
                chosenSuggestion.trim().toUpperCase() === sugg;
              return (
                <div
                  key={`left-sugg-${idx}-${sugg}`}
                  style={{ transitionDelay: showSuggestionsColumns ? `${idx * 65}ms` : '0ms' }}
                  className={`px-3 py-2.5 rounded-xl border-2 text-center font-serif font-black text-sm lg:text-base tracking-wider uppercase backdrop-blur-md transition-all duration-500 truncate ${
                    showSuggestionsColumns ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
                  } ${
                    isChosen
                      ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-stone-950 border-white shadow-[0_0_28px_rgba(251,191,36,0.9)] scale-105'
                      : 'bg-gradient-to-b from-[#2b2014]/90 to-[#140e08]/95 border-amber-500/45 text-amber-100 shadow-[0_6px_16px_rgba(0,0,0,0.6)]'
                  }`}
                >
                  {sugg}
                </div>
              );
            })}
          </div>
        )}

        {/* COLONNA DESTRA: 7 Parole Suggerimento fissate all'estremo destro dello schermo (Step 3, ordine casuale) */}
        {rightSuggestions.length > 0 && (
          <div
            className={`absolute right-3 xl:right-5 2xl:right-7 bottom-6 xl:bottom-10 2xl:bottom-16 z-20 flex flex-col gap-2.5 w-40 xl:w-48 2xl:w-60 transition-all duration-700 ease-out ${
              showSuggestionsColumns
                ? 'opacity-100 translate-x-0 pointer-events-auto'
                : 'opacity-0 translate-x-10 pointer-events-none'
            }`}
            aria-hidden={!showSuggestionsColumns}
          >
            <div className="text-center text-[10px] font-serif font-black uppercase tracking-[0.22em] text-amber-400/80 mb-0.5">
              ✦ Indizi ✦
            </div>
            {rightSuggestions.map((sugg, idx) => {
              const isChosen =
                Boolean(chosenSuggestion) &&
                chosenSuggestion.trim().toUpperCase() === sugg;
              return (
                <div
                  key={`right-sugg-${idx}-${sugg}`}
                  style={{ transitionDelay: showSuggestionsColumns ? `${(idx + 7) * 55}ms` : '0ms' }}
                  className={`px-3 py-2.5 rounded-xl border-2 text-center font-serif font-black text-sm lg:text-base tracking-wider uppercase backdrop-blur-md transition-all duration-500 truncate ${
                    showSuggestionsColumns ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
                  } ${
                    isChosen
                      ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-stone-950 border-white shadow-[0_0_28px_rgba(251,191,36,0.9)] scale-105'
                      : 'bg-gradient-to-b from-[#2b2014]/90 to-[#140e08]/95 border-amber-500/45 text-amber-100 shadow-[0_6px_16px_rgba(0,0,0,0.6)]'
                  }`}
                >
                  {sugg}
                </div>
              );
            })}
          </div>
        )}

        <div className="relative z-10 w-full max-w-7xl flex flex-col items-center">
          
          {/* HEADER DEL TEMPIO */}
          <div className="flex flex-col items-center mb-5">
            <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-mono font-bold uppercase tracking-widest mb-1 shadow-sm">
              <span>🏛️</span> IL PAVIMENTO SACRO DEL TEMPIO <span>•</span> MANCHE {currentManche + 1}
            </div>
            <h1 className="text-4xl lg:text-5xl font-black font-serif tracking-widest text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-200 to-amber-500 drop-shadow-[0_4px_16px_rgba(245,158,11,0.5)] uppercase">
              PASSWORD
            </h1>
          </div>

          {/* LE 3 COLONNE SQUADRE (TOTEM IN PIETRA) */}
          <div className="flex w-full justify-between gap-6 mb-7 max-w-6xl">
            {[1, 2, 3].map(t => {
              const rank = getTeamRank(t);
              const hasFinished = rank !== null;
              const isActive = currentTeam === t;
              const isExcluded = excludedTeams.includes(t);
              const medal = getMedal(t);
              const currentTeamName = boardTeamNames[t - 1] || `SQUADRA ${t}`;
              
              let borderColor = 'border-stone-700/80 bg-stone-900/60';
              if (rank === 1) {
                borderColor = 'border-yellow-400 shadow-[0_0_35px_rgba(250,204,21,0.5)] bg-yellow-950/40';
              } else if (rank === 2) {
                borderColor = 'border-stone-300 shadow-[0_0_25px_rgba(209,213,219,0.4)] bg-stone-800/50';
              } else if (rank === 3 && !isExcluded) {
                borderColor = 'border-amber-600 shadow-[0_0_20px_rgba(217,119,6,0.4)] bg-amber-950/40';
              } else if (isActive && !isExcluded) {
                borderColor = t === 1 
                  ? 'border-red-500 bg-red-950/30 shadow-[0_0_30px_rgba(239,68,68,0.4)]' 
                  : t === 2 
                    ? 'border-blue-500 bg-blue-950/30 shadow-[0_0_30px_rgba(59,130,246,0.4)]' 
                    : 'border-emerald-500 bg-emerald-950/30 shadow-[0_0_30px_rgba(16,185,129,0.4)]';
              }

              return (
                <div 
                  key={t} 
                  className={`flex flex-col items-center flex-1 p-3.5 rounded-2xl border-2 transition-all duration-500 backdrop-blur-md relative overflow-hidden
                    ${borderColor}
                    ${isActive && !hasFinished ? 'scale-105 ring-2 ring-amber-400/50 shadow-2xl' : 'opacity-90'}
                    ${isExcluded ? 'opacity-40 grayscale border-stone-800' : ''}`}
                >
                  {/* Bagliore attivo per la squadra di turno */}
                  {isActive && !hasFinished && !isExcluded && (
                    <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-transparent via-amber-400 to-transparent animate-pulse" />
                  )}

                  <h2 className={`text-xl lg:text-2xl font-black font-serif tracking-wider mb-2.5 flex items-center gap-2 ${
                    t === 1 ? 'text-red-400' : t === 2 ? 'text-sky-400' : 'text-emerald-400'
                  }`}>
                    <span className="truncate">{currentTeamName}</span>
                    {medal && <span className="text-2xl">{medal}</span>}
                    {isExcluded && <span className="text-xs text-red-500 font-sans font-bold">(ESCLUSA)</span>}
                  </h2>

                  <div className="flex flex-col gap-1.5 w-full">
                    {getTeamWords(`team${t}` as WordType).map((w, i) => (
                      <div 
                        key={i} 
                        className={`text-white px-3 py-1.5 rounded-xl text-center font-serif font-black text-sm shadow-md animate-bounce border ${
                          t === 1 
                            ? 'bg-red-700/80 border-red-400/60 shadow-[0_0_15px_rgba(239,68,68,0.4)]' 
                            : t === 2 
                              ? 'bg-blue-700/80 border-sky-400/60 shadow-[0_0_15px_rgba(56,189,248,0.4)]' 
                              : 'bg-emerald-700/80 border-emerald-400/60 shadow-[0_0_15px_rgba(52,211,153,0.4)]'
                        }`}
                      >
                        {w.word}
                      </div>
                    ))}
                    {getTeamWords(`team${t}` as WordType).length === 0 && (
                      <div className="py-2 text-center text-xs font-serif text-stone-500 italic">
                        Ancora nessuna parola
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* AREA PRINCIPALE: GRIGLIA MATTONELLE + ALTARE SUGGERIMENTO */}
          <div className="flex gap-4 xl:gap-6 2xl:gap-10 items-center justify-center shrink-0">
            
            {/* GRIGLIA DEL PAVIMENTO DEL TEMPIO (3x4 MATTONELLE IN PIETRA) */}
            <div className="bg-gradient-to-b from-[#241c14]/90 via-[#19130d]/95 to-[#0e0b07]/95 p-4 2xl:p-6 rounded-3xl border-4 border-amber-600/50 shadow-[0_20px_50px_rgba(0,0,0,0.8),inset_0_0_40px_rgba(245,158,11,0.15)] backdrop-blur-md relative">
              
              {/* Angolari in pietra scolpita per la griglia */}
              <div className="absolute top-2 left-2 text-xs text-amber-500/40 select-none">𓃭</div>
              <div className="absolute top-2 right-2 text-xs text-amber-500/40 select-none">𓃭</div>
              <div className="absolute bottom-2 left-2 text-xs text-amber-500/40 select-none">𓆣</div>
              <div className="absolute bottom-2 right-2 text-xs text-amber-500/40 select-none">𓆣</div>

              <div className="grid grid-cols-3 gap-2.5 xl:gap-3 2xl:gap-4">
                {grid.map((item, i) => {
                  const isGuessedOrReveal = item.guessed || revealAll;
                  const isBeingRevealed = activeReveal?.index === i;
                  
                  let tileClasses = "";
                  if (isGuessedOrReveal) {
                    if (item.type === 'team1') {
                      tileClasses = "bg-gradient-to-b from-red-600 via-red-700 to-red-950 border-2 border-red-400 text-white shadow-[0_0_25px_rgba(239,68,68,0.7)] scale-105";
                    } else if (item.type === 'team2') {
                      tileClasses = "bg-gradient-to-b from-blue-600 via-sky-700 to-blue-950 border-2 border-sky-400 text-white shadow-[0_0_25px_rgba(56,189,248,0.7)] scale-105";
                    } else if (item.type === 'team3') {
                      tileClasses = "bg-gradient-to-b from-emerald-600 via-emerald-700 to-emerald-950 border-2 border-emerald-400 text-white shadow-[0_0_25px_rgba(52,211,153,0.7)] scale-105";
                    } else if (item.type === 'bomb') {
                      tileClasses = "bg-gradient-to-b from-stone-950 via-red-950/80 to-black border-2 border-red-700/80 text-red-400/90 shadow-[0_0_20px_rgba(185,28,28,0.6)] line-through scale-95 opacity-85";
                    } else {
                      // Neutral
                      tileClasses = "bg-stone-850/70 border-2 border-stone-700 text-stone-500 scale-95 shadow-inner opacity-75";
                    }
                  } else {
                    // Mattonella di tempio antica non ancora svelata
                    tileClasses = `bg-gradient-to-b from-[#423525] via-[#2c2217] to-[#19130c] border-2 border-t-amber-400/60 border-l-amber-400/40 border-r-stone-950/90 border-b-stone-950/90 text-amber-100 shadow-[0_6px_16px_rgba(0,0,0,0.6)] hover:border-amber-400 hover:shadow-[0_0_25px_rgba(245,158,11,0.4)] hover:scale-105 active:scale-95 cursor-pointer`;
                  }

                  return (
                    <div
                      key={i}
                      onClick={() => handleWordClick(i)}
                      className={`
                        relative w-36 h-20 xl:w-40 xl:h-24 2xl:w-48 2xl:h-28 flex flex-col items-center justify-center text-center p-2 2xl:p-3 rounded-2xl font-serif font-black transition-all duration-500 select-none overflow-hidden
                        ${tileClasses}
                        ${isBeingRevealed ? 'ring-4 ring-amber-400 shadow-[0_0_40px_rgba(245,158,11,0.8)] animate-pulse scale-105' : ''}
                      `}
                    >
                      {/* Texture decorativa interna per le mattonelle sigillate */}
                      {!isGuessedOrReveal && (
                        <>
                          <div className="absolute top-1.5 left-2 text-[9px] text-amber-400/30 select-none font-serif">𓃭</div>
                          <div className="absolute top-1.5 right-2 text-[9px] text-amber-400/30 select-none font-serif">𓃭</div>
                          <div className="absolute bottom-1.5 left-2 text-[9px] text-amber-400/30 select-none font-serif">𓆣</div>
                          <div className="absolute bottom-1.5 right-2 text-[9px] text-amber-400/30 select-none font-serif">𓆣</div>
                          <div className="absolute inset-1 rounded-xl border border-amber-500/15 pointer-events-none" />
                        </>
                      )}

                      {/* Icona bomba se rivelata */}
                      {isGuessedOrReveal && item.type === 'bomb' && (
                        <span className="text-xl mb-0.5">💣</span>
                      )}

                      {/* Testo della parola */}
                      <span className={`text-base sm:text-lg tracking-wider uppercase drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] ${
                        isGuessedOrReveal && item.type === 'neutral' ? 'text-stone-500 line-through' : ''
                      }`}>
                        {!isGuessedOrReveal || item.type !== 'neutral' || revealAll ? item.word : ''}
                      </span>

                      {/* Badge squadra se conquistata */}
                      {isGuessedOrReveal && (item.type === 'team1' || item.type === 'team2' || item.type === 'team3') && (
                        <span className="text-[9px] font-mono font-bold tracking-widest uppercase mt-1 px-2 py-0.5 rounded-full bg-black/50 border border-white/20 text-white/90">
                          {item.type === 'team1' ? boardTeamNames[0] || 'SQ 1' : item.type === 'team2' ? boardTeamNames[1] || 'SQ 2' : boardTeamNames[2] || 'SQ 3'}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ALTARE DEL MEDAGLIONE SOLARE (SUGGERIMENTO DEI PRESCELTI) */}
            <div className="flex flex-col items-center">
              <div className="relative w-44 h-44 xl:w-48 xl:h-48 2xl:w-64 2xl:h-64 rounded-full bg-gradient-to-br from-[#3b2d1c] via-[#241a10] to-[#100b07] border-4 border-amber-500/70 shadow-[0_0_50px_rgba(245,158,11,0.35),inset_0_0_30px_rgba(0,0,0,0.8)] flex flex-col items-center justify-center p-4 2xl:p-6 text-center overflow-hidden">
                
                {/* Cerchi concentrici scolpiti tipo medaglione Indiana Jones */}
                <div className="absolute inset-3 rounded-full border border-amber-500/30 pointer-events-none" />
                <div className="absolute inset-6 rounded-full border border-dashed border-amber-500/20 pointer-events-none animate-[spin_60s_linear_infinite]" />
                
                <span className="relative z-10 text-amber-400/80 text-[11px] font-serif uppercase tracking-[0.25em] mb-2 font-black">
                  ✦ Suggerimento ✦
                </span>

                <span className="relative z-10 text-2xl lg:text-3xl font-black font-serif text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-yellow-200 to-amber-500 drop-shadow-[0_4px_12px_rgba(245,158,11,0.6)] uppercase px-2 leading-tight">
                  {chosenSuggestion || "???"}
                </span>

                <span className="relative z-10 text-[10px] text-stone-400 uppercase tracking-widest font-mono mt-3">
                  Dai Prescelti
                </span>
              </div>
            </div>

          </div>
        </div>

        {/* Large Round Timer in alto a destra (uguale a Box 4) per 10 secondi dopo il suggerimento */}
        {showSuggestionTimer && (
          <div className="absolute top-6 right-10 flex flex-col items-center justify-center bg-zinc-950/90 border-2 border-red-500/50 p-4 rounded-3xl shadow-2xl backdrop-blur-md z-30 animate-fade-in w-[150px] h-[150px]">
            <span className="text-[9px] font-black uppercase tracking-widest text-red-400 mb-1.5">
              TEMPO
            </span>
            <div className="relative w-[90px] h-[90px]">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                <circle
                  cx="60"
                  cy="60"
                  r={timerRadius}
                  fill="none"
                  stroke="rgb(39 39 42)"
                  strokeWidth="8"
                />
                <circle
                  cx="60"
                  cy="60"
                  r={timerRadius}
                  fill="none"
                  stroke="rgb(239 68 68)"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={timerCircumference}
                  strokeDashoffset={timerStrokeOffset}
                  className="transition-[stroke-dashoffset] duration-100 ease-linear"
                  style={{ filter: 'drop-shadow(0 0 8px rgba(239,68,68,0.7))' }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-3xl font-black text-red-400 tabular-nums leading-none">
                  {Math.ceil(timerDisplay)}
                </span>
                <span className="text-[8px] font-black uppercase tracking-wider text-red-400/60 mt-0.5">sec</span>
              </div>
            </div>
          </div>
        )}

        {/* Cronometro circolare in alto a destra per i 10 secondi di scelta indizio del prescelto */}
        {showPresceltoTimer && (() => {
          const isUrgent = presceltoTimerDisplay <= 3;
          const strokeColor = isUrgent ? 'rgb(239 68 68)' : 'rgb(251 191 36)';
          const glowColor = isUrgent ? 'rgba(239,68,68,0.75)' : 'rgba(251,191,36,0.7)';
          return (
            <div
              className={`absolute top-6 right-10 flex flex-col items-center justify-center bg-zinc-950/90 border-2 p-4 rounded-3xl shadow-2xl backdrop-blur-md z-30 animate-fade-in w-[150px] h-[150px] ${
                isUrgent ? 'border-red-500/70 animate-pulse' : 'border-amber-400/60'
              }`}
            >
              <span
                className={`text-[8px] font-black uppercase tracking-widest mb-1.5 text-center leading-tight ${
                  isUrgent ? 'text-red-400' : 'text-amber-300'
                }`}
              >
                SCELTA INDIZIO
              </span>
              <div className="relative w-[90px] h-[90px]">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                  <circle
                    cx="60"
                    cy="60"
                    r={timerRadius}
                    fill="none"
                    stroke="rgb(39 39 42)"
                    strokeWidth="8"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r={timerRadius}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={timerCircumference}
                    strokeDashoffset={presceltoTimerStrokeOffset}
                    className="transition-[stroke-dashoffset] duration-100 ease-linear"
                    style={{ filter: `drop-shadow(0 0 8px ${glowColor})` }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className={`text-3xl font-black tabular-nums leading-none ${isUrgent ? 'text-red-400' : 'text-amber-300'}`}>
                    {Math.ceil(presceltoTimerDisplay)}
                  </span>
                  <span className={`text-[8px] font-black uppercase tracking-wider mt-0.5 ${isUrgent ? 'text-red-400/60' : 'text-amber-300/60'}`}>
                    sec
                  </span>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {gameOver && (
        <div className="fixed inset-0 bg-black/90 flex flex-col items-center justify-center z-50 animate-in fade-in zoom-in duration-300">
          <h2 className="text-7xl font-black text-red-600 mb-8 animate-pulse text-center px-4">
            {gameOver}
          </h2>
          <button 
            onClick={() => window.location.reload()}
            className="px-12 py-4 bg-white text-black font-black text-2xl rounded-full hover:bg-red-600 hover:text-white transition-all"
          >
            RICOMINCIA
          </button>
        </div>
      )}
    </div>
  );
};

export default PasswordBoard;
