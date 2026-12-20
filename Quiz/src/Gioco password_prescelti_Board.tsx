import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useGameData } from './context/GameDataContext';
import { useScores } from './context/ScoreContext';
import { useSyncedState } from './hooks/useSyncedState';
import { assetUrl } from './lib/assetUrl';
import { BussolottiOverlay } from './Gioco password_squadre_Board';
import {
  getInitialPasswordGrid,
  getPasswordBox3StarterIdx,
  lockPasswordBox3StarterIdx,
  getPasswordTurnSequence,
  findNextPasswordTeamInLoop,
  PASSWORD_STARTER_IDX_KEY,
  PASSWORD_STARTER_LOCKED_KEY,
  type WordItem
} from './lib/passwordUtils';
import type { ActiveRevealData } from './components/TempleWordSuspenseOverlay';
import { templeSoundFX } from './lib/templeSoundFX';
import { useTimerTicking } from './lib/timerSoundFX';
import { playTeamBookingSound } from './lib/teamBookingSound';

const getStoredActiveReveal = (): ActiveRevealData | null => {
  try {
    const raw = localStorage.getItem('password_active_reveal');
    return raw && raw !== 'null' ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

type RankType = 1 | 2 | 3;
type BussolottiStatus = 'pending' | 'active' | 'done';

const teamColors = {
  team1: 'bg-red-600 border-red-400',
  team2: 'bg-blue-600 border-blue-400',
  team3: 'bg-green-600 border-green-400',
  bomb: 'bg-black border-red-600',
  neutral: 'bg-gray-600 border-gray-400'
};

const PasswordPresceltiBoard: React.FC<{ interactive?: boolean; ipadMode?: boolean; isPresenter?: boolean }> = ({ interactive = true, ipadMode = false, isPresenter }) => {
  const gameDataRaw = useGameData();
  const { scores } = useScores();
  if (!gameDataRaw) return <div className="text-white flex items-center justify-center w-full h-full">In attesa di dati...</div>;

  const [currentManche, setCurrentManche] = useState<number>(() => {
    const stored = localStorage.getItem('password_current_manche');
    return stored ? parseInt(stored, 10) : 0;
  });
  const [starterIdx, setStarterIdx] = useState<number>(() => getPasswordBox3StarterIdx(scores));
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
  const [excludedTeams, setExcludedTeams] = useState<number[]>(() => {
    const stored = localStorage.getItem('password_excluded_teams');
    try {
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [chosenSuggestion, setChosenSuggestion] = useState<string>(() => {
    const stored = localStorage.getItem('password_chosen_suggestion');
    return stored || "";
  });
  const [grid, setGrid] = useState<WordItem[]>([]);
  const [activeReveal, setActiveReveal] = useState<ActiveRevealData | null>(getStoredActiveReveal);
  const lastPlayedRevealTsRef = useRef<number | null>(activeReveal?.timestamp ?? null);
  const revealOutcomeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevTimerDisplayRef = useRef(0);
  const gongPlayedForRef = useRef<number>(0);

  const manches = gameDataRaw.manches;
  const gameData = manches[currentManche] || manches[0];

  const [audioPlaying, setAudioPlaying] = useSyncedState<boolean>('playstate_password_squadre_audio_playing', false);
  const [presentationStep, setPresentationStep] = useSyncedState<number>(
    `playstate_password_step_m${currentManche}`,
    0
  );
  const [suggestionTimerEndAt, setSuggestionTimerEndAt] = useSyncedState<number>(
    'password_suggestion_timer_end',
    0
  );
  const [timerDisplay, setTimerDisplay] = useState<number>(0);

  // Timer sincronizzato da 10s per il prescelto che deve scegliere la parola indizio
  const [presceltoTimerEndAt, setPresceltoTimerEndAt] = useSyncedState<number>(
    'password_prescelto_timer_end',
    0
  );
  const [presceltoTimerDisplay, setPresceltoTimerDisplay] = useState<number>(0);
  const presceltoTimerEndAtRef = useRef<number>(presceltoTimerEndAt);
  presceltoTimerEndAtRef.current = presceltoTimerEndAt;
  const prevPresceltoDisplayRef = useRef<number>(0);
  const presceltoGongPlayedForRef = useRef<number>(0);

  const writePresceltoTimer = useCallback((endAt: number) => {
    presceltoTimerEndAtRef.current = endAt;
    setPresceltoTimerEndAt(endAt);
    const str = String(endAt);
    localStorage.setItem('password_prescelto_timer_end', str);
    window.dispatchEvent(new CustomEvent('local-storage-update', {
      detail: { key: 'password_prescelto_timer_end', value: str }
    }));
  }, [setPresceltoTimerEndAt]);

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
    if (!presceltoTimerEndAt) {
      setPresceltoTimerDisplay(0);
      prevPresceltoDisplayRef.current = 0;
      return;
    }
    const tick = () => {
      setPresceltoTimerDisplay(Math.max(0, (presceltoTimerEndAt - Date.now()) / 1000));
    };
    tick();
    const id = setInterval(tick, 50);
    return () => clearInterval(id);
  }, [presceltoTimerEndAt]);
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
  const [winnersOrder, setWinnersOrder] = useState<number[]>(() => {
    const stored = localStorage.getItem('password_winners_order');
    try {
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const isMancheOver =
    winnersOrder.length >= 2 ||
    (winnersOrder.length >= 1 && excludedTeams.length > 0) ||
    excludedTeams.length >= 2;

  const getTeamForRank = (rank: RankType): number | null => {
    if (rank === 1) return winnersOrder[0] || null;
    if (rank === 2) {
      if (winnersOrder[1]) return winnersOrder[1];
      if (winnersOrder[0] && excludedTeams.length > 0) {
        const remaining = [1, 2, 3].find(t => t !== winnersOrder[0] && !excludedTeams.includes(t));
        return remaining || null;
      }
      return null;
    }
    if (rank === 3) {
      if (excludedTeams.length > 0) return excludedTeams[0];
      if (winnersOrder[2]) return winnersOrder[2];
      if (winnersOrder.length >= 2) {
        const remaining = [1, 2, 3].find(t => !winnersOrder.includes(t));
        return remaining || null;
      }
      return null;
    }
    return null;
  };

  const handleBussolottiComplete = () => {
    if (activeBussolottiRank) {
      const newStatus = { ...bussolottiStatus, [activeBussolottiRank]: 'done' as BussolottiStatus };
      setBussolottiStatus(newStatus);
      setActiveBussolottiRank(null);
      localStorage.setItem(`password_bussolotti_status_m${currentManche}`, JSON.stringify(newStatus));
      localStorage.setItem('password_bussolotti_status', JSON.stringify(newStatus));
      localStorage.setItem(`password_active_bussolotti_m${currentManche}`, JSON.stringify(null));
      localStorage.setItem('password_active_bussolotti', JSON.stringify(null));
      localStorage.removeItem(`password_bussolotti_${activeBussolottiRank}_selected_idx`);
      localStorage.removeItem(`password_bussolotti_${activeBussolottiRank}_show_all`);
      localStorage.removeItem(`password_bussolotti_${activeBussolottiRank}_awarded`);
    }
  };

  const musicaIntro = (gameData as any).musicaIntro;

  const audioRef = React.useRef<HTMLAudioElement | null>(null);

  const shouldPlayAudio = React.useMemo(() => {
    if (!interactive) return false;
    const mode = new URLSearchParams(window.location.search).get('mode');
    const isSandbox = new URLSearchParams(window.location.search).get('sandbox') === 'true';
    if (mode === 'games' || mode === 'scores' || mode === 'ipad' || mode === 'broadcast' || mode === 'broadcast-hud' || mode === 'obs-remote') return false;
    return isPresenter || mode === 'presenter' || isSandbox || !mode;
  }, [interactive, isPresenter]);

  useEffect(() => {
    if (
      suggestionTimerEndAt > 0 &&
      prevTimerDisplayRef.current > 0 &&
      timerDisplay <= 0 &&
      gongPlayedForRef.current !== suggestionTimerEndAt
    ) {
      gongPlayedForRef.current = suggestionTimerEndAt;
      if (shouldPlayAudio) {
        templeSoundFX.playSuggestionGong();
      }
    }
    prevTimerDisplayRef.current = timerDisplay;
  }, [timerDisplay, suggestionTimerEndAt, shouldPlayAudio]);

  // Gong alla scadenza del timer 10s per la scelta della parola indizio del prescelto (solo controller/relatore)
  useEffect(() => {
    if (
      !ipadMode &&
      presceltoTimerEndAt > 0 &&
      prevPresceltoDisplayRef.current > 0 &&
      presceltoTimerDisplay <= 0 &&
      presceltoGongPlayedForRef.current !== presceltoTimerEndAt
    ) {
      presceltoGongPlayedForRef.current = presceltoTimerEndAt;
      if (shouldPlayAudio) {
        templeSoundFX.playSuggestionGong();
      }
    }
    prevPresceltoDisplayRef.current = presceltoTimerDisplay;
  }, [ipadMode, presceltoTimerDisplay, presceltoTimerEndAt, shouldPlayAudio]);

  // Ticchettio meccanico durante entrambi i timer del Gioco 3 (scelta indizio prescelto + risposta squadra)
  const isPresceltoTimerRunning =
    presentationStep >= 2 &&
    activeBussolottiRank === null &&
    !isMancheOver &&
    !chosenSuggestion &&
    presceltoTimerEndAt > 0 &&
    presceltoTimerDisplay > 0;
  const isSuggestionTimerRunning =
    presentationStep >= 2 &&
    activeBussolottiRank === null &&
    !isMancheOver &&
    suggestionTimerEndAt > 0 &&
    timerDisplay > 0;
  useTimerTicking(
    isPresceltoTimerRunning || isSuggestionTimerRunning,
    !ipadMode && shouldPlayAudio
  );

  // Avvio automatico (ingresso in Step 2) e arresto del timer 10s prescelto
  const prevPresceltoStepRef = useRef<{ step: number; manche: number }>({
    step: presentationStep,
    manche: currentManche,
  });
  useEffect(() => {
    const prev = prevPresceltoStepRef.current;
    prevPresceltoStepRef.current = { step: presentationStep, manche: currentManche };
    if (ipadMode || !shouldPlayAudio) return;

    const shouldStop =
      presentationStep < 3 ||
      activeBussolottiRank !== null ||
      isMancheOver ||
      Boolean(chosenSuggestion);

    if (shouldStop) {
      if (presceltoTimerEndAtRef.current > 0) {
        writePresceltoTimer(0);
      }
      return;
    }

    if (prev.manche === currentManche && prev.step < 3 && presentationStep >= 3) {
      writePresceltoTimer(Date.now() + 10000);
    }
  }, [ipadMode, shouldPlayAudio, presentationStep, currentManche, activeBussolottiRank, isMancheOver, chosenSuggestion, writePresceltoTimer]);

  const activeRevealTs = activeReveal?.timestamp;
  const activeRevealType = activeReveal?.type;
  const activeRevealTeam = activeReveal?.team;

  useEffect(() => {
    if (!shouldPlayAudio) {
      if (revealOutcomeTimeoutRef.current) {
        clearTimeout(revealOutcomeTimeoutRef.current);
        revealOutcomeTimeoutRef.current = null;
      }
      return;
    }
    if (!activeRevealTs || !activeRevealType || activeRevealTeam === undefined) return;
    if (lastPlayedRevealTsRef.current === activeRevealTs) return;

    lastPlayedRevealTsRef.current = activeRevealTs;

    if (revealOutcomeTimeoutRef.current) {
      clearTimeout(revealOutcomeTimeoutRef.current);
      revealOutcomeTimeoutRef.current = null;
    }

    templeSoundFX.playRevealStart();

    revealOutcomeTimeoutRef.current = setTimeout(() => {
      revealOutcomeTimeoutRef.current = null;
      templeSoundFX.playRevealOutcome(activeRevealType, activeRevealTeam);
    }, 1700);
  }, [activeRevealTs, activeRevealType, activeRevealTeam, shouldPlayAudio]);

  const prevTurnStateRef = useRef<{ manche: number; team: number }>({
    manche: currentManche,
    team: currentTeam,
  });

  useEffect(() => {
    const prev = prevTurnStateRef.current;
    prevTurnStateRef.current = { manche: currentManche, team: currentTeam };
    if (shouldPlayAudio && prev.manche === currentManche && prev.team !== currentTeam) {
      playTeamBookingSound();
    }
  }, [currentManche, currentTeam, shouldPlayAudio]);

  useEffect(() => {
    return () => {
      if (revealOutcomeTimeoutRef.current) {
        clearTimeout(revealOutcomeTimeoutRef.current);
        revealOutcomeTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setAudioPlaying(false);
  }, [currentManche]);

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

      const nextStarter = getPasswordBox3StarterIdx();
      setStarterIdx(nextStarter);

      const team = localStorage.getItem(`password_current_team_m${mancheIdx}`) || localStorage.getItem('password_current_team');
      if (team && team !== "null") {
        setCurrentTeam(parseInt(team, 10));
      } else {
        const seq = getPasswordTurnSequence(mancheIdx, nextStarter);
        setCurrentTeam(seq[0]);
      }

      const excluded = localStorage.getItem(`password_excluded_teams_m${mancheIdx}`) || localStorage.getItem('password_excluded_teams');
      if (excluded && excluded !== "null") {
        try {
          setExcludedTeams(JSON.parse(excluded));
        } catch {}
      } else {
        setExcludedTeams([]);
      }

      const storedGrid = localStorage.getItem(`password_grid_state_m${mancheIdx}`) || localStorage.getItem('password_grid_state');
      if (storedGrid && storedGrid !== "null") {
        try {
          setGrid(JSON.parse(storedGrid));
        } catch {}
      }

      const sugg = localStorage.getItem(`password_chosen_suggestion_m${mancheIdx}`) || localStorage.getItem('password_chosen_suggestion');
      if (sugg && sugg !== "null") {
        setChosenSuggestion(sugg);
      } else {
        setChosenSuggestion("");
      }

      const winners = localStorage.getItem(`password_winners_order_m${mancheIdx}`) || localStorage.getItem('password_winners_order');
      if (winners && winners !== "null") {
        try {
          setWinnersOrder(JSON.parse(winners));
        } catch {}
      } else {
        setWinnersOrder([]);
      }

      const bStatus = localStorage.getItem(`password_bussolotti_status_m${mancheIdx}`) || localStorage.getItem('password_bussolotti_status');
      if (bStatus && bStatus !== "null") {
        try {
          setBussolottiStatus(JSON.parse(bStatus));
        } catch {}
      } else {
        setBussolottiStatus({ 1: 'pending', 2: 'pending', 3: 'pending' });
      }

      const bActive = localStorage.getItem(`password_active_bussolotti_m${mancheIdx}`) || localStorage.getItem('password_active_bussolotti');
      if (bActive !== null && bActive !== "null") {
        try {
          setActiveBussolottiRank(JSON.parse(bActive));
        } catch {}
      } else {
        setActiveBussolottiRank(null);
      }

      const nextReveal = getStoredActiveReveal();
      setActiveReveal(prev => (prev?.timestamp === nextReveal?.timestamp ? prev : nextReveal));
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
      localStorage.setItem('password_active_bussolotti', JSON.stringify(null));
      localStorage.setItem('password_bussolotti_manche', currentManche.toString());
    }
  }, [currentManche]);

  useEffect(() => {
    // Inizializza la griglia deterministica per la manche attuale
    const storedGrid = localStorage.getItem(`password_grid_state_m${currentManche}`);
    if (storedGrid && storedGrid !== "null") {
      try {
        const parsed = JSON.parse(storedGrid);
        setGrid(parsed);
        localStorage.setItem('password_grid_state', storedGrid);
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

  // Prima che il Box 3 sia effettivamente iniziato, aggiorna dinamicamente la squadra di partenza
  // in base alla squadra in svantaggio (Domanda 1 = svantaggio, Domanda 2 = dx, Domanda 3 = ultima)
  useEffect(() => {
    const isLocked = localStorage.getItem(PASSWORD_STARTER_LOCKED_KEY) === 'true';
    const nextStarter = getPasswordBox3StarterIdx(scores, !isLocked);
    setStarterIdx(nextStarter);

    if (!isLocked && !localStorage.getItem(`password_current_team_m${currentManche}`)) {
      const expectedFirstTeam = getPasswordTurnSequence(currentManche, nextStarter)[0];
      prevTurnStateRef.current = { manche: currentManche, team: expectedFirstTeam };
      setCurrentTeam(expectedFirstTeam);
      if (localStorage.getItem('password_current_team') !== expectedFirstTeam.toString()) {
        localStorage.setItem('password_current_team', expectedFirstTeam.toString());
        window.dispatchEvent(new Event('storage'));
        window.dispatchEvent(new CustomEvent('local-storage-update', {
          detail: { key: 'password_current_team', value: expectedFirstTeam.toString() }
        }));
      }
    }
  }, [scores, currentManche]);

  const selectSuggestion = (sugg: string) => {
    const newSugg = chosenSuggestion === sugg ? "" : sugg;
    if (newSugg) {
      const lockedStarter = lockPasswordBox3StarterIdx(scores);
      setStarterIdx(lockedStarter);
      if (!localStorage.getItem(`password_current_team_m${currentManche}`)) {
        localStorage.setItem(`password_current_team_m${currentManche}`, currentTeam.toString());
        localStorage.setItem('password_current_team', currentTeam.toString());
      }
    }
    setChosenSuggestion(newSugg);
    localStorage.setItem(`password_chosen_suggestion_m${currentManche}`, newSugg);
    localStorage.setItem('password_chosen_suggestion', newSugg);

    const timerEnd = newSugg ? Date.now() + 10000 : 0;
    if (newSugg) {
      writePresceltoTimer(0);
    }
    setSuggestionTimerEndAt(timerEnd);
    localStorage.setItem('password_suggestion_timer_end', timerEnd.toString());

    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('local-storage-update', {
      detail: { key: 'password_chosen_suggestion', value: newSugg }
    }));
  };

  const currentTurnSequence = getPasswordTurnSequence(currentManche, starterIdx);

  const handleWordClick = (index: number) => {
    if (!grid[index] || grid[index].guessed || excludedTeams.includes(currentTeam)) return;

    const lockedStarter = lockPasswordBox3StarterIdx(scores);
    setStarterIdx(lockedStarter);
    if (!localStorage.getItem(`password_current_team_m${currentManche}`)) {
      localStorage.setItem(`password_current_team_m${currentManche}`, currentTeam.toString());
      localStorage.setItem('password_current_team', currentTeam.toString());
    }

    const newGrid = [...grid];
    const clickedWord = { ...newGrid[index] };
    clickedWord.guessed = true;
    clickedWord.guessedBy = currentTeam;
    newGrid[index] = clickedWord;
    setGrid(newGrid);

    const revealData: ActiveRevealData = {
      index,
      word: clickedWord.word,
      type: clickedWord.type,
      team: currentTeam,
      timestamp: Date.now()
    };
    if (shouldPlayAudio) {
      templeSoundFX.resume();
    }
    setActiveReveal(revealData);
    localStorage.setItem('password_active_reveal', JSON.stringify(revealData));

    // Reset countdown timers on word click
    writePresceltoTimer(0);
    setSuggestionTimerEndAt(0);
    localStorage.setItem('password_suggestion_timer_end', '0');

    let newExcluded = [...excludedTeams];
    if (clickedWord.type === 'bomb') {
      newExcluded.push(currentTeam);
      setExcludedTeams(newExcluded);
      localStorage.setItem(`password_excluded_teams_m${currentManche}`, JSON.stringify(newExcluded));
      localStorage.setItem('password_excluded_teams', JSON.stringify(newExcluded));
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
    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('local-storage-update', {
      detail: { key: 'password_grid_state', value: JSON.stringify(newGrid) }
    }));
  };

  const advanceTurnInLoop = (direction: 1 | -1) => {
    const lockedStarter = lockPasswordBox3StarterIdx(scores);
    setStarterIdx(lockedStarter);
    const currentSeq = getPasswordTurnSequence(currentManche, lockedStarter);
    const targetTeam = findNextPasswordTeamInLoop(
      currentSeq,
      currentTeam,
      direction,
      excludedTeams,
      winnersOrder
    );

    setCurrentTeam(targetTeam);
    setChosenSuggestion("");
    setSuggestionTimerEndAt(0);

    localStorage.setItem(`password_current_team_m${currentManche}`, targetTeam.toString());
    localStorage.setItem('password_current_team', targetTeam.toString());
    localStorage.removeItem('password_chosen_suggestion');
    localStorage.removeItem(`password_chosen_suggestion_m${currentManche}`);
    localStorage.removeItem('password_suggestion_timer_end');
    if (presentationStep >= 3 && activeBussolottiRank === null && !isMancheOver) {
      writePresceltoTimer(Date.now() + 10000);
    } else {
      writePresceltoTimer(0);
    }
    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('local-storage-update', {
      detail: { key: 'password_current_team', value: targetTeam.toString() }
    }));
    playTeamBookingSound();
  };

  const nextTurn = () => advanceTurnInLoop(1);
  const prevTurn = () => advanceTurnInLoop(-1);

  const resetGame = () => {
    if (!confirm("Sei sicuro di voler resettare l'intero gioco (tutte le manche)?")) return;

    if (revealOutcomeTimeoutRef.current) {
      clearTimeout(revealOutcomeTimeoutRef.current);
      revealOutcomeTimeoutRef.current = null;
    }
    lastPlayedRevealTsRef.current = null;
    setActiveReveal(null);

    const keysToRemove = [
      'password_current_manche',
      'password_current_round',
      'password_current_team',
      PASSWORD_STARTER_IDX_KEY,
      PASSWORD_STARTER_LOCKED_KEY,
      'password_excluded_teams',
      'password_grid_state',
      'password_active_reveal',
      'password_chosen_suggestion',
      'password_suggestion_timer_end',
      'password_prescelto_timer_end',
      'password_winners_order',
      'password_bussolotti_status',
      'password_active_bussolotti',
      'password_bussolotti_manche',
      'playstate_password_bussolotti_selected_idx',
      'playstate_password_bussolotti_show_all',
      'playstate_password_squadre_audio_playing'
    ];
    // Rimuovi anche le chiavi per manche
    for (let m = 0; m < 10; m++) {
      keysToRemove.push(
        `password_grid_state_m${m}`,
        `password_excluded_teams_m${m}`,
        `password_winners_order_m${m}`,
        `password_chosen_suggestion_m${m}`,
        `password_bussolotti_status_m${m}`,
        `password_active_bussolotti_m${m}`,
        `password_current_team_m${m}`,
        `password_current_round_m${m}`,
        `playstate_password_step_m${m}`
      );
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
    setPresentationStep(0);
    setAudioPlaying(false);
    setSuggestionTimerEndAt(0);
    setPresceltoTimerEndAt(0);
    
    const freshStarter = getPasswordBox3StarterIdx(scores, true);
    const firstSeq = getPasswordTurnSequence(0, freshStarter);
    prevTurnStateRef.current = { manche: 0, team: firstSeq[0] };
    setStarterIdx(freshStarter);
    setCurrentManche(0);
    setCurrentTeam(firstSeq[0]);
    setExcludedTeams([]);
    setWinnersOrder([]);
    setChosenSuggestion("");
    localStorage.setItem('password_current_manche', '0');
    localStorage.setItem('password_current_team', firstSeq[0].toString());
    
    const m0 = manches[0] || gameData;
    if (m0) {
      const initial = getInitialPasswordGrid(m0, 0);
      setGrid(initial);
      localStorage.setItem('password_grid_state_m0', JSON.stringify(initial));
      localStorage.setItem('password_grid_state', JSON.stringify(initial));
    }
    
    window.dispatchEvent(new Event('storage'));
  };

  const [presceltiTeamNames, setPresceltiTeamNames] = useState<string[]>(['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3']);

  useEffect(() => {
    const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed?.punteggi?.nomiSquadre) {
          setPresceltiTeamNames(parsed.punteggi.nomiSquadre);
        }
      } catch {}
    }
  }, []);

  const rawSuggerimenti = (gameData as any).suggerimenti;
  const legacySuggerimenti = (gameData as any).suggerimenti_turni 
    ? (gameData as any).suggerimenti_turni.flat(2) 
    : [];
  const suggestionsSource: string[] = (Array.isArray(rawSuggerimenti) && rawSuggerimenti.some(Boolean))
    ? rawSuggerimenti
    : legacySuggerimenti;
  
  const mancheSuggestions: string[] = suggestionsSource
    .map((s: string) => (s || '').trim())
    .filter(Boolean);

  const isWordGuessed = (word: string) => {
    return grid.find(w => w.word === word.toUpperCase())?.guessed;
  };
  return (
    <div className={`w-full min-h-screen bg-slate-900 text-white font-sans ${ipadMode ? 'p-3 sm:p-6' : 'p-8'}`}>
      {!ipadMode ? (
        <div className="flex justify-between items-center mb-8 gap-4 flex-wrap">
          <div>
            <h1 className="text-4xl font-bold text-yellow-500">
              VISTA PRESCELTI / CONDUTTORE
            </h1>
            <div className="flex items-center gap-4 mt-1">
              <p className="text-slate-400 font-bold">MANCHE {currentManche + 1} di {manches.length}</p>
              {(gameData as any).musicaIntro && (
                <button
                  type="button"
                  onClick={() => setAudioPlaying(prev => !prev)}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    audioPlaying 
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white animate-pulse' 
                      : 'bg-slate-700 hover:bg-slate-650 text-slate-350 border border-slate-600'
                  }`}
                >
                  {audioPlaying ? '🔊 Stop Intro' : '🎵 Play Intro'}
                </button>
              )}
            </div>
          </div>

          {/* Controller Step Presentazione */}
          <div className="flex items-center gap-2 bg-slate-800/90 px-3 py-2 rounded-2xl border border-slate-700 shadow-xl">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 mr-1">
              Schermo Pubblico:
            </span>
            <button
              type="button"
              onClick={() => setPresentationStep(0)}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                presentationStep === 0
                  ? 'bg-yellow-500 text-slate-950 shadow-md ring-2 ring-yellow-400/50'
                  : 'bg-slate-700/60 hover:bg-slate-700 text-slate-300'
              }`}
            >
              Step 0: Sfondo
            </button>
            <button
              type="button"
              onClick={() => setPresentationStep(1)}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                presentationStep === 1
                  ? 'bg-yellow-500 text-slate-950 shadow-md ring-2 ring-yellow-400/50'
                  : 'bg-slate-700/60 hover:bg-slate-700 text-slate-300'
              }`}
            >
              Step 1: Canzone & Immagine
            </button>
            <button
              type="button"
              onClick={() => setPresentationStep(2)}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                presentationStep === 2
                  ? 'bg-yellow-500 text-slate-950 shadow-md ring-2 ring-yellow-400/50'
                  : 'bg-slate-700/60 hover:bg-slate-700 text-slate-300'
              }`}
            >
              Step 2: Parole & Cerchio
            </button>
            <button
              type="button"
              onClick={() => setPresentationStep(3)}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                presentationStep === 3
                  ? 'bg-yellow-500 text-slate-950 shadow-md ring-2 ring-yellow-400/50'
                  : 'bg-slate-700/60 hover:bg-slate-700 text-slate-300'
              }`}
            >
              Step 3: 14 Indizi
            </button>
          </div>

          <button 
            onClick={resetGame}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 rounded font-bold text-sm cursor-pointer"
          >
            RESET TOTALE
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5 mb-4 bg-slate-800/60 p-3 rounded-xl border border-slate-700/50 shadow-md">
          <div className="flex justify-between items-center">
            <div>
              <span className="text-[10px] text-yellow-500 font-black tracking-widest uppercase block">GIOCO 3: PASSWORD PRESCELTI</span>
              <span className="text-sm font-bold">MANCHE {currentManche + 1} / {manches.length}</span>
            </div>
            {(gameData as any).musicaIntro && (
              <button
                type="button"
                onClick={() => setAudioPlaying(prev => !prev)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                  audioPlaying 
                    ? 'bg-emerald-600 text-white animate-pulse' 
                    : 'bg-slate-700 text-slate-350 border border-slate-600'
                }`}
              >
                {audioPlaying ? '🔊 Stop Intro' : '🎵 Play Intro'}
              </button>
            )}
          </div>
          {/* Step Selector per iPad (solo lettura) */}
          <div className="flex items-center gap-1.5 pt-2 border-t border-slate-700/60">
            <span className="text-[10px] font-black uppercase text-slate-400 shrink-0">
              Schermo:
            </span>
            <div
              className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-black text-center truncate ${
                presentationStep === 0
                  ? 'bg-yellow-500 text-slate-950 shadow ring-1 ring-yellow-400'
                  : 'bg-slate-700/80 text-slate-300'
              }`}
            >
              0: Sfondo
            </div>
            <div
              className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-black text-center truncate ${
                presentationStep === 1
                  ? 'bg-yellow-500 text-slate-950 shadow ring-1 ring-yellow-400'
                  : 'bg-slate-700/80 text-slate-300'
              }`}
            >
              1: Canzone & Img
            </div>
            <div
              className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-black text-center truncate ${
                presentationStep === 2
                  ? 'bg-yellow-500 text-slate-950 shadow ring-1 ring-yellow-400'
                  : 'bg-slate-700/80 text-slate-300'
              }`}
            >
              2: Gioco
            </div>
            <div
              className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-black text-center truncate ${
                presentationStep === 3
                  ? 'bg-yellow-500 text-slate-950 shadow ring-1 ring-yellow-400'
                  : 'bg-slate-700/80 text-slate-300'
              }`}
            >
              3: Indizi
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col xl:flex-row gap-4 xl:gap-8 mb-8">
        <div className="flex-1">
          <h2 className="text-lg sm:text-2xl font-bold mb-3 sm:mb-4 text-slate-300">Mappa Parole (Griglia)</h2>
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            {grid.map((item, i) => (
              <div
                key={i}
                onClick={() => {
                  if (!ipadMode && interactive && !item.guessed) {
                    handleWordClick(i);
                  }
                }}
                className={`p-2 sm:p-3 rounded border sm:border-2 text-xs sm:text-sm font-bold text-center transition-all ${teamColors[item.type]} ${item.guessed ? 'opacity-30 scale-95' : !ipadMode ? 'cursor-pointer hover:scale-105 active:scale-95' : 'cursor-default'}`}
              >
                {item.word}
                {item.type === 'bomb' && <span className="block text-[8px] sm:text-[10px] text-red-450 font-black">BOMBA</span>}
                {item.guessed && <span className="block text-[8px] sm:text-[10px] text-white/50 font-black">INDOVINATA</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="w-full xl:w-[480px] flex flex-col gap-4">
          <div className="bg-slate-800 p-4 sm:p-5 rounded-xl border border-slate-700 shadow-xl flex flex-col">
            <div className="flex flex-col gap-2 mb-3 sm:mb-4 bg-slate-900/60 p-3 rounded-xl border border-slate-700/60">
              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-400 text-[10px] sm:text-xs uppercase font-black">Turno di</span>
                <span className={`text-xl sm:text-2xl font-black truncate ${currentTeam === 1 ? 'text-red-400' : currentTeam === 2 ? 'text-blue-400' : 'text-green-400'}`}>
                  {presceltiTeamNames[currentTeam - 1] || `SQUADRA ${currentTeam}`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-700/50">
                <span className="text-slate-400 text-[10px] uppercase font-black shrink-0">
                  Ordine ↻
                </span>
                <div className="flex items-center gap-1 min-w-0 flex-wrap justify-end">
                  {currentTurnSequence.map((t, idx) => {
                    const isActive = currentTeam === t;
                    const isExcluded = excludedTeams.includes(t);
                    const hasWon = winnersOrder.includes(t);
                    const teamBadgeColor =
                      t === 1
                        ? isActive
                          ? 'bg-red-600 text-white border-red-300 shadow-sm'
                          : 'bg-red-950/50 text-red-300/80 border-red-500/30'
                        : t === 2
                          ? isActive
                            ? 'bg-blue-600 text-white border-blue-300 shadow-sm'
                            : 'bg-blue-950/50 text-blue-300/80 border-blue-500/30'
                          : isActive
                            ? 'bg-emerald-600 text-white border-emerald-300 shadow-sm'
                            : 'bg-emerald-950/50 text-emerald-300/80 border-emerald-500/30';
                    return (
                      <React.Fragment key={t}>
                        {idx > 0 && <span className="text-slate-500 text-[10px] font-black">→</span>}
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase truncate max-w-[115px] transition-all ${teamBadgeColor} ${
                            isExcluded ? 'opacity-40 line-through grayscale' : hasWon ? 'opacity-60' : ''
                          }`}
                        >
                          {presceltiTeamNames[t - 1] || `SQ ${t}`}
                          {hasWon && ' ✓'}
                        </span>
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Timer 10s scelta parola indizio per il prescelto (visibile su Relatore e iPad) */}
            {!chosenSuggestion && presentationStep >= 3 && activeBussolottiRank === null && !isMancheOver && (() => {
              const isRunning = presceltoTimerEndAt > 0 && presceltoTimerDisplay > 0;
              const isExpired = presceltoTimerEndAt > 0 && presceltoTimerDisplay <= 0;
              const isUrgent = (isRunning && presceltoTimerDisplay <= 3) || isExpired;
              const progressPct = isRunning ? Math.min(100, Math.max(0, (presceltoTimerDisplay / 10) * 100)) : 0;
              return (
                <div
                  className={`mb-3 rounded-xl border px-3 py-2 transition-all ${
                    isUrgent
                      ? 'bg-red-950/80 border-red-500/80 shadow-[0_0_20px_rgba(239,68,68,0.35)] animate-pulse'
                      : isRunning
                        ? 'bg-amber-950/60 border-amber-400/70 shadow-[0_0_16px_rgba(245,158,11,0.2)]'
                        : 'bg-slate-900/70 border-slate-700/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[10px] sm:text-xs font-black uppercase tracking-wider truncate ${
                        isUrgent ? 'text-red-300' : isRunning ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      ⏱ Scelta indizio (Prescelto)
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs sm:text-sm font-black tabular-nums ${
                          isUrgent
                            ? 'bg-red-600 text-white'
                            : isRunning
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-slate-800 text-slate-300 border border-slate-600'
                        }`}
                      >
                        {isExpired ? 'SCADUTO!' : isRunning ? `${Math.ceil(presceltoTimerDisplay)}s` : '10s'}
                      </span>
                      {!ipadMode && (
                        isRunning ? (
                          <>
                            <button
                              type="button"
                              onClick={() => writePresceltoTimer(Date.now() + 10000)}
                              className="px-2 py-0.5 rounded-md bg-slate-700 hover:bg-slate-600 text-amber-200 text-[11px] font-black cursor-pointer transition-all active:scale-95"
                              title="Riavvia timer 10s"
                            >
                              ↺
                            </button>
                            <button
                              type="button"
                              onClick={() => writePresceltoTimer(0)}
                              className="px-2 py-0.5 rounded-md bg-red-700/80 hover:bg-red-600 text-white text-[11px] font-black cursor-pointer transition-all active:scale-95"
                              title="Ferma timer"
                            >
                              ⏹
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => writePresceltoTimer(Date.now() + 10000)}
                            className="px-2 py-0.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-black uppercase cursor-pointer transition-all active:scale-95"
                            title="Avvia timer da 10 secondi per il prescelto"
                          >
                            ▶ Avvia 10s
                          </button>
                        )
                      )}
                    </div>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-black/50 overflow-hidden">
                    <div
                      className={`h-full transition-[width] duration-75 ease-linear ${
                        isUrgent ? 'bg-red-500' : 'bg-amber-400'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              );
            })()}

            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-2">
                <h2 className="text-xs sm:text-sm font-black text-yellow-400 uppercase tracking-wide flex items-center gap-1.5">
                  <span>💡 Suggerimenti</span>
                  <span className="text-slate-400 text-[11px] font-normal lowercase">(Manche {currentManche + 1})</span>
                </h2>
                <span className="text-[10px] font-bold text-slate-300 bg-slate-700/60 px-2 py-0.5 rounded-full border border-slate-600">
                  {mancheSuggestions.length} parole
                </span>
              </div>
              {chosenSuggestion && (
                <button
                  type="button"
                  onClick={() => selectSuggestion("")}
                  className="text-[11px] text-red-400 hover:text-red-300 font-bold underline cursor-pointer"
                >
                  Deseleziona
                </button>
              )}
            </div>

            {/* Griglia delle 14 parole di suggerimento */}
            <div className="grid grid-cols-2 gap-2 mb-3 max-h-[360px] overflow-y-auto pr-1">
              {mancheSuggestions.map((s: string, i: number) => {
                const isSelected = chosenSuggestion === s;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => selectSuggestion(s)}
                    className={`py-2 sm:py-2.5 px-2.5 sm:px-3 rounded-xl font-bold text-xs sm:text-sm transition-all border-2 flex items-center justify-between text-left cursor-pointer active:scale-95 ${
                      isSelected
                        ? 'bg-yellow-500 text-black border-white shadow-lg shadow-yellow-500/25 scale-[1.02] ring-2 ring-yellow-400 font-black'
                        : 'bg-slate-700/80 hover:bg-slate-650 text-white border-slate-600 hover:border-yellow-400/60'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`text-[10px] font-mono shrink-0 ${isSelected ? 'text-black/60' : 'text-slate-400'}`}>
                        {i + 1}.
                      </span>
                      <span className="truncate uppercase font-extrabold">{s}</span>
                    </div>
                    {isSelected && (
                      <span className="text-black font-black text-xs shrink-0 ml-1">✓</span>
                    )}
                  </button>
                );
              })}
              {mancheSuggestions.length === 0 && (
                <div className="col-span-2 p-4 text-center text-xs text-slate-400 bg-slate-900/50 rounded-lg border border-dashed border-slate-700">
                  Nessun suggerimento configurato per questa manche.
                </div>
              )}
            </div>

            {!ipadMode && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={prevTurn}
                  className="flex-1 py-2.5 sm:py-3 bg-slate-700 hover:bg-slate-650 text-white font-black text-xs sm:text-sm rounded-xl transition-all shadow border border-slate-600 uppercase tracking-tighter cursor-pointer"
                  title="Torna alla squadra precedente (in loop)"
                >
                  ← Indietro
                </button>
                <button
                  type="button"
                  onClick={nextTurn}
                  className="flex-1 py-2.5 sm:py-3 font-black text-xs sm:text-sm rounded-xl transition-all shadow-lg uppercase tracking-tighter bg-white hover:bg-yellow-400 text-black cursor-pointer"
                  title="Passa alla squadra successiva (in loop)"
                >
                  Prossimo →
                </button>
              </div>
            )}
            
            {chosenSuggestion ? (
              <div className="mt-3 p-2.5 bg-yellow-500 text-black rounded-xl flex items-center justify-between shadow-lg animate-pulse font-black">
                <div className="flex items-center gap-2 truncate">
                  <span className="text-[9px] uppercase tracking-wider bg-black/20 text-black px-1.5 py-0.5 rounded font-black">
                    INVIATO A SCHERMO
                  </span>
                  <span className="text-sm font-black truncate">{chosenSuggestion}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {suggestionTimerEndAt > 0 && timerDisplay > 0 && (
                    <span className="px-2 py-0.5 bg-red-600 text-white font-mono text-xs font-black rounded-full shadow animate-bounce">
                      ⏱ {Math.ceil(timerDisplay)}s
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => selectSuggestion("")}
                    className="text-[10px] bg-black/20 hover:bg-black/30 px-2 py-1 rounded text-black font-bold uppercase shrink-0 cursor-pointer ml-1"
                  >
                    ✕ Rimuovi
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 p-2 bg-slate-900/50 border border-slate-700/60 rounded-xl text-center text-[11px] text-slate-400">
                👆 Clicca su uno dei 14 suggerimenti per mostrarlo sullo schermo
              </div>
            )}
          </div>
        </div>
      </div>

      {!ipadMode && (
        <div className="bg-slate-800 p-6 rounded-2xl border border-slate-700">
          <h2 className="text-2xl font-bold mb-6 text-center">Riepilogo Squadre (Manche {currentManche + 1})</h2>
          <div className="grid grid-cols-3 gap-6">
            {[1, 2, 3].map(t => (
              <div key={t} className={`p-4 rounded-xl border-2 transition-all ${excludedTeams.includes(t) ? 'opacity-40 grayscale border-gray-600' : (t === 1 ? 'border-red-600 bg-red-900/10' : t === 2 ? 'border-blue-600 bg-blue-900/10' : 'border-green-600 bg-green-900/10')}`}>
                <h3 className="text-xl font-bold mb-4 text-center">
                  {presceltiTeamNames[t - 1] || `SQUADRA ${t}`} {excludedTeams.includes(t) && "❌"}
                </h3>
                <div className="flex flex-col gap-2">
                  {gameData[`squadra${t}` as keyof typeof gameData].map((w: string, i: number) => {
                    const guessed = isWordGuessed(w);
                    const colorClass = t === 1 ? 'bg-red-600' : t === 2 ? 'bg-blue-600' : 'bg-green-600';
                    return (
                      <div key={i} className={`p-2 rounded text-center font-bold transition-all ${guessed ? colorClass : 'bg-slate-700 text-slate-400'}`}>
                        {w} {guessed && "✓"}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeBussolottiRank !== null && getTeamForRank(activeBussolottiRank) && (
        <BussolottiOverlay 
          key={`bussolotti-${activeBussolottiRank}-${currentManche}`}
          rank={activeBussolottiRank} 
          teamNum={getTeamForRank(activeBussolottiRank)!} 
          bussolottiConfig={gameData.bussolotti}
          onComplete={handleBussolottiComplete} 
        />
      )}
    </div>
  );
};

export default PasswordPresceltiBoard;

