import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useGameData } from './context/GameDataContext';
import { useSyncedState } from './hooks/useSyncedState';
import { assetUrl, sanitizeSetupStateWithKnownAssets } from './lib/assetUrl';
import { getPhraseLetter, isPhraseLetterToken, normalizeFraseTempoItem, parsePhraseTokens } from './lib/fraseTempoUtils';
import { useScores } from './context/ScoreContext';
import { box2SuspenseSoundFX } from './lib/box2SuspenseSoundFX';
import { playTimerGongSound, useTimerTicking } from './lib/timerSoundFX';

const getBonusSlotIndex = (slideBonus: string): number => {
  if (!slideBonus) return 0;
  const s = slideBonus.toLowerCase().trim();
  if (s === 'dado' || s === '0') return 0;
  if (s === 'switch' || s === '1') return 1;
  if (s === 'arco' || s === '2') return 2;
  if (s === 'scudo' || s === '3') return 3;
  return 0;
};

const getBonusDisplayEmoji = (slideBonus: string): string => {
  if (!slideBonus) return '';
  const s = slideBonus.toLowerCase().trim();
  if (s === 'dado' || s === '0') return '🎲';
  if (s === 'switch' || s === '1') return '🔄';
  if (s === 'arco' || s === '2') return '🏹';
  if (s === 'scudo' || s === '3') return '🛡️';
  return '🎁';
};

const FraseConTempo_Board: React.FC<{ interactive?: boolean; revealAll?: boolean; isPresenter?: boolean }> = ({ interactive = true, revealAll = false, isPresenter: isPresenterProp }) => {
  const phrasesData = useGameData();
  const slideId = phrasesData.slideId ?? 'sandbox';

  const isPresenter = (() => {
    if (typeof window === 'undefined') return false;
    const mode = new URLSearchParams(window.location.search).get('mode');
    if (
      mode === 'games' ||
      mode === 'scores' ||
      mode === 'broadcast' ||
      mode === 'broadcast-hud' ||
      mode === 'ipad' ||
      mode === 'obs-remote'
    ) {
      return false;
    }
    if (isPresenterProp !== undefined) return isPresenterProp;
    return true;
  })();

  // Active phrase index from parent slide or synced state
  const defaultPhraseIndex = typeof phrasesData.currentPhraseIndex === 'number' ? phrasesData.currentPhraseIndex : 0;
  const [index] = useSyncedState(`playstate_${slideId}_index`, defaultPhraseIndex);
  const phraseIndex = typeof phrasesData.currentPhraseIndex === 'number' ? phrasesData.currentPhraseIndex : index;

  // Phrase list from configuration or defaults
  const phraseList = (phrasesData.frasi ?? []).map(normalizeFraseTempoItem);
  const phrase = normalizeFraseTempoItem(phraseList[phraseIndex % Math.max(phraseList.length, 1)] || '');

  // Construct a unique prefix for this specific phrase index to preserve state individually
  const phrasePrefix = `playstate_${slideId}_p${phraseIndex}`;

  // Synced states specific to the current phrase index
  const [tokens, setTokens] = useSyncedState<string[]>(`${phrasePrefix}_tokens`, []);
  const [revealed, setRevealed] = useSyncedState<boolean>(`${phrasePrefix}_revealed`, false);
  const [auctionValue, setAuctionValue] = useSyncedState<number>(`${phrasePrefix}_auction_value`, 15);
  const [auctionLocked, setAuctionLocked] = useSyncedState<boolean>(`${phrasePrefix}_auction_locked`, false);
  const [letterCounter, setLetterCounter] = useSyncedState<number>(`${phrasePrefix}_letter_counter`, 15);
  const [calledLetters, setCalledLetters] = useSyncedState<string[]>(`${phrasePrefix}_called_letters`, []);
  const [wrongLetter, setWrongLetter] = useSyncedState<string | null>(`${phrasePrefix}_wrong_letter`, null);
  const [guessTimerEndAt, setGuessTimerEndAt] = useSyncedState<number>(`${phrasePrefix}_guess_timer_end`, 0);
  const [timerPhase, setTimerPhase] = useSyncedState<'none' | 'letter' | 'final'>(`${phrasePrefix}_timer_phase`, 'none');
  const [showError, setShowError] = useSyncedState<boolean>(`${phrasePrefix}_show_error`, false);
  const prevShowErrorRef = useRef<boolean>(showError);
  const [showSuccess, setShowSuccess] = useSyncedState<boolean>(`${phrasePrefix}_show_success`, false);

  // New Synced States for steps, winning team selection and score tracking
  const [step, setStep] = useSyncedState<number>(`${phrasePrefix}_step`, 0);
  const [winningTeamIndex, setWinningTeamIndex] = useSyncedState<number | null>(`${phrasePrefix}_winning_team`, null);
  const [scoreAwarded, setScoreAwarded] = useSyncedState<boolean>(`${phrasePrefix}_score_awarded`, false);

  // Scores context
  const { bonuses, awardBonusAndPoints } = useScores();

  // Load general setup config for team names
  const [setupState, setSetupState] = useState<any>(null);
  const loadSetup = useCallback(() => {
    const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
    if (saved) {
      try {
        setSetupState(sanitizeSetupStateWithKnownAssets(JSON.parse(saved)));
      } catch (e) {
        console.error('Error parsing setup state:', e);
      }
    }
  }, []);

  useEffect(() => {
    loadSetup();
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'imperio_quiz_setup_config_v1') {
        loadSetup();
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [loadSetup]);

  const [syncedTeamNames] = useSyncedState<string[] | null>('playstate_team_names', null);
  const teamNames: string[] =
    (Array.isArray(syncedTeamNames) && syncedTeamNames.length === 3 ? syncedTeamNames : null) ||
    setupState?.punteggi?.nomiSquadre ||
    ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'];

  // Award scores and handle bonus duplicate rules (awards 4000 extra points instead if team already has that bonus in Gioco 4)
  const awardPointsAndBonus = useCallback((t: number) => {
    // 1. Punti base configurati nel setup
    const rawPunti = (phrase as any).punti;
    const basePoints = (rawPunti !== undefined && rawPunti !== null && rawPunti !== '') 
      ? (Number(rawPunti) || 0) 
      : 0;

    const bonusKey = phrase.bonus;
    if (bonusKey && typeof bonusKey === 'string' && bonusKey.trim() !== '') {
      const b = getBonusSlotIndex(bonusKey);
      if (bonuses[t]?.[b]) {
        // Gioco 4 regola doppio bonus: se la squadra ha già quel particolare bonus, riceve 4000 punti extra
        awardBonusAndPoints(t, basePoints + 4000);
      } else {
        // Altrimenti riceve i punti base e ottiene il bonus
        awardBonusAndPoints(t, basePoints, b);
      }
    } else {
      if (basePoints > 0) {
        awardBonusAndPoints(t, basePoints);
      }
    }
  }, [phrase.punti, phrase.bonus, bonuses, awardBonusAndPoints]);

  // Local states
  const [targetTokens, setTargetTokens] = useState<string[]>([]);
  const [strikeActive, setStrikeActive] = useState(false);
  const [timerDisplay, setTimerDisplay] = useState(0);
  const prevLetterCounter = useRef(letterCounter);
  const prevTimerDisplay = useRef(0);
  const gongPlayedFor = useRef<number | null>(null);
  const [assetRefresh, setAssetRefresh] = useState(0);

  useEffect(() => {
    const refresh = () => setAssetRefresh((value) => value + 1);
    window.addEventListener('idb-file-loaded', refresh);
    return () => window.removeEventListener('idb-file-loaded', refresh);
  }, []);

  const playTone = useCallback((frequency: number, duration: number, type: OscillatorType, volume: number, endFrequency?: number) => {
    if (!isPresenter) return;
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioContextClass();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(frequency, ctx.currentTime);
      if (endFrequency) osc.frequency.exponentialRampToValueAtTime(endFrequency, ctx.currentTime + duration);
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + duration);
      setTimeout(() => ctx.close(), duration * 1000 + 100);
    } catch { /* Audio non disponibile */ }
  }, [isPresenter]);

  const playHammerSound = useCallback(() => {
    playTone(145, 0.18, 'triangle', 0.3, 65);
    setTimeout(() => playTone(75, 0.28, 'sine', 0.22, 42), 35);
  }, [playTone]);

  const playGongSound = useCallback(() => {
    if (!isPresenter || !interactive) return;
    playTimerGongSound();
  }, [isPresenter, interactive]);

  // Ticchettio meccanico mentre scorre il timer (sia 7s per lettera sia 10s risposta finale)
  useTimerTicking(
    auctionLocked && winningTeamIndex !== null && step === 7 && !revealed && guessTimerEndAt > 0 && timerDisplay > 0,
    isPresenter && interactive
  );

  // Trigger gavel strike animation when letter counter changes after lock
  useEffect(() => {
    if (auctionLocked && letterCounter < prevLetterCounter.current) {
      prevLetterCounter.current = letterCounter;
      setStrikeActive(true);
      playHammerSound();
      const timer = setTimeout(() => setStrikeActive(false), 350);
      return () => clearTimeout(timer);
    }
    prevLetterCounter.current = letterCounter;
  }, [letterCounter, auctionLocked, playHammerSound]);

  const playErrorSound = useCallback(() => playTone(220, 0.4, 'square', 0.28, 90), [playTone]);

  // Gestione dell'animazione di errore (reset dopo 800ms + suono X coerente su Relatore/Sandbox)
  useEffect(() => {
    const wasError = prevShowErrorRef.current;
    prevShowErrorRef.current = showError;
    if (showError) {
      if (!wasError && isPresenter && interactive) {
        box2SuspenseSoundFX.playErrorReveal();
      }
      const timer = setTimeout(() => setShowError(false), 800);
      return () => clearTimeout(timer);
    }
  }, [showError, setShowError, isPresenter, interactive]);

  // Gestione dell'animazione di successo / sfondo verde (reset dopo 1000ms)
  useEffect(() => {
    if (showSuccess) {
      const timer = setTimeout(() => setShowSuccess(false), 1000);
      return () => clearTimeout(timer);
    }
  }, [showSuccess, setShowSuccess]);

  // Nasconde la lettera sbagliata dopo 3 secondi
  useEffect(() => {
    if (!wrongLetter) return;
    const timer = setTimeout(() => setWrongLetter(null), 3000);
    return () => clearTimeout(timer);
  }, [wrongLetter, setWrongLetter]);

  const LETTER_TIMER_SECONDS = 7;
  const FINAL_ANSWER_TIMER_SECONDS = 10;

  // Aggiorna il display del cronometro circolare (7s per ogni lettera conquistata + 10s finali per la risposta)
  useEffect(() => {
    if (!guessTimerEndAt) {
      setTimerDisplay(0);
      prevTimerDisplay.current = 0;
      return;
    }
    const tick = () => {
      setTimerDisplay(Math.max(0, (guessTimerEndAt - Date.now()) / 1000));
    };
    tick();
    const id = setInterval(tick, 50);
    return () => clearInterval(id);
  }, [guessTimerEndAt]);

  useEffect(() => {
    if (guessTimerEndAt > 0 && prevTimerDisplay.current > 0 && timerDisplay <= 0 && gongPlayedFor.current !== guessTimerEndAt) {
      gongPlayedFor.current = guessTimerEndAt;
      playGongSound();
    }
    prevTimerDisplay.current = timerDisplay;
  }, [timerDisplay, guessTimerEndAt, playGongSound]);

  const initGame = useCallback((idx: number) => {
    if (phraseList.length === 0) {
      setTargetTokens([]);
      return;
    }
    const configuredPhrase = phraseList[idx % phraseList.length];
    const targets = parsePhraseTokens(configuredPhrase.testo);
    setTargetTokens(targets);

    // If tokens for this phrase are not yet initialized in localStorage, set them up
    const phrasePrefix = `playstate_${slideId}_p${idx}`;
    const savedTokens = localStorage.getItem(`${phrasePrefix}_tokens`);
    if (savedTokens) {
      try {
        const parsed = JSON.parse(savedTokens);
        if (parsed.length === targets.length) {
          return;
        }
      } catch (e) {}
    }
    const visible = new Set(configuredPhrase.lettereVisibili || []);
    const initialTokens = targets.map((t, tokenIndex) => (isPhraseLetterToken(t) ? (visible.has(tokenIndex) ? t : '_') : t));
    localStorage.setItem(`${phrasePrefix}_tokens`, JSON.stringify(initialTokens));
    localStorage.setItem(`${phrasePrefix}_called_letters`, JSON.stringify([]));
    localStorage.setItem(`${phrasePrefix}_auction_value`, '15');
    localStorage.setItem(`${phrasePrefix}_auction_locked`, 'false');
    localStorage.setItem(`${phrasePrefix}_letter_counter`, '15');
    localStorage.setItem(`${phrasePrefix}_wrong_letter`, 'null');
    localStorage.setItem(`${phrasePrefix}_guess_timer_end`, '0');
    localStorage.setItem(`${phrasePrefix}_timer_phase`, 'none');
    localStorage.setItem(`${phrasePrefix}_step`, '0');
    localStorage.setItem(`${phrasePrefix}_winning_team`, 'null');
    localStorage.setItem(`${phrasePrefix}_score_awarded`, 'false');
    localStorage.setItem(`${phrasePrefix}_show_error`, 'false');
    localStorage.setItem(`${phrasePrefix}_show_success`, 'false');

    window.dispatchEvent(new StorageEvent('storage', {
      key: `${phrasePrefix}_tokens`,
      newValue: JSON.stringify(initialTokens),
      storageArea: localStorage
    }));
    window.dispatchEvent(new StorageEvent('storage', {
      key: `${phrasePrefix}_called_letters`,
      newValue: JSON.stringify([]),
      storageArea: localStorage
    }));
    window.dispatchEvent(new StorageEvent('storage', {
      key: `${phrasePrefix}_step`,
      newValue: '0',
      storageArea: localStorage
    }));
    window.dispatchEvent(new StorageEvent('storage', {
      key: `${phrasePrefix}_winning_team`,
      newValue: null,
      storageArea: localStorage
    }));
    window.dispatchEvent(new StorageEvent('storage', {
      key: `${phrasePrefix}_score_awarded`,
      newValue: 'false',
      storageArea: localStorage
    }));
    window.dispatchEvent(new StorageEvent('storage', {
      key: `${phrasePrefix}_timer_phase`,
      newValue: 'none',
      storageArea: localStorage
    }));
  }, [phraseList, slideId]);

  useEffect(() => {
    initGame(phraseIndex);
  }, [phraseIndex, initGame]);

  const processLetter = useCallback((key: string) => {
    if (revealed || calledLetters.includes(key)) return;
    if (auctionLocked && letterCounter <= 0) return;

    const letterInPhrase = targetTokens.some(t => isPhraseLetterToken(t) && getPhraseLetter(t) === key);

    setCalledLetters(prev => [...prev, key]);

    if (auctionLocked) {
      const nextCount = Math.max(0, letterCounter - 1);
      setLetterCounter(nextCount);
      if (nextCount > 0) {
        setTimerPhase('letter');
        setGuessTimerEndAt(Date.now() + LETTER_TIMER_SECONDS * 1000);
      } else {
        setTimerPhase('final');
        setGuessTimerEndAt(Date.now() + FINAL_ANSWER_TIMER_SECONDS * 1000);
      }
    }

    if (letterInPhrase) {
      setTokens(prev => prev.map((t, i) => (isPhraseLetterToken(targetTokens[i]) && getPhraseLetter(targetTokens[i]) === key ? targetTokens[i] : t)));
    } else {
      setWrongLetter(key);
      playErrorSound();
    }
  }, [revealed, calledLetters, targetTokens, auctionLocked, letterCounter, setCalledLetters, setLetterCounter, setTimerPhase, setGuessTimerEndAt, setTokens, setWrongLetter, playErrorSound]);

  // Audio ref for stacchetto / confirmation song
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
    };
  }, [phraseIndex, phrasePrefix]);

  const handleCorrectGuess = useCallback(() => {
    if (revealed) return;
    setGuessTimerEndAt(0);
    setTimerPhase('none');
    setShowSuccess(true);
    playTone(523.25, 0.35, 'sine', 0.25);
    setTimeout(() => playTone(659.25, 0.35, 'sine', 0.25), 110);
    setTimeout(() => playTone(783.99, 0.55, 'sine', 0.25), 220);
    setRevealed(true);
    setTokens([...targetTokens]);
    setStep(8);

    // Riproduzione Canzone di Conferma / Stacchetto se presente (solo finestra Relatore / Sandbox)
    if (isPresenter && phrase.confermaAudio) {
      const resolved = assetUrl(phrase.confermaAudio);
      if (resolved) {
        try {
          if (!audioRef.current || audioRef.current.src !== resolved) {
            if (audioRef.current) audioRef.current.pause();
            audioRef.current = new Audio(resolved);
          }
          audioRef.current.currentTime = 0;
          audioRef.current.play().catch(e => console.log('Autoplay stacchetto:', e));
        } catch (err) {
          console.error('Errore riproduzione stacchetto:', err);
        }
      }
    }

    // Award scores
    if (winningTeamIndex !== null && !scoreAwarded) {
      awardPointsAndBonus(winningTeamIndex);
      setScoreAwarded(true);
    }
  }, [revealed, targetTokens, phrase.confermaAudio, winningTeamIndex, scoreAwarded, isPresenter, awardPointsAndBonus, setGuessTimerEndAt, setTimerPhase, setStep, setTokens, setRevealed, setShowSuccess, playTone]);

  const handleWrongGuess = useCallback(() => {
    if (revealed) return;
    setGuessTimerEndAt(0);
    setTimerPhase('none');
    if (isPresenter && interactive) box2SuspenseSoundFX.resume();
    setShowError(true);
    setRevealed(true);
    setTokens([...targetTokens]);
    setStep(8);

    // Riproduzione Canzone di Conferma / Stacchetto anche in caso di errore (solo finestra Relatore / Sandbox dopo la croce rossa di 800ms)
    if (isPresenter && phrase.confermaAudio) {
      const resolved = assetUrl(phrase.confermaAudio);
      if (resolved) {
        setTimeout(() => {
          try {
            if (!audioRef.current || audioRef.current.src !== resolved) {
              if (audioRef.current) audioRef.current.pause();
              audioRef.current = new Audio(resolved);
            }
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(e => console.log('Autoplay stacchetto (dopo errore):', e));
          } catch (err) {
            console.error('Errore riproduzione stacchetto (dopo errore):', err);
          }
        }, 800);
      }
    }

    // Award scores to other two teams
    if (winningTeamIndex !== null && !scoreAwarded) {
      const otherTeams = [0, 1, 2].filter(idx => idx !== winningTeamIndex);
      otherTeams.forEach(t => {
        awardPointsAndBonus(t);
      });
      setScoreAwarded(true);
    }
  }, [revealed, targetTokens, phrase.confermaAudio, winningTeamIndex, scoreAwarded, isPresenter, interactive, awardPointsAndBonus, setGuessTimerEndAt, setTimerPhase, setStep, setTokens, setRevealed, setShowError]);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (
      document.activeElement?.tagName === 'INPUT' ||
      document.activeElement?.tagName === 'TEXTAREA'
    ) {
      return;
    }

    if (e.metaKey || e.ctrlKey) return;

    // Backspace / Delete to clear/reset tokens
    if (e.key === 'Backspace' || e.key === 'Delete') {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      const visible = new Set(phrase.lettereVisibili || []);
      const initialTokens = targetTokens.map((t, tokenIndex) => (isPhraseLetterToken(t) ? (visible.has(tokenIndex) ? t : '_') : t));
      setTokens(initialTokens);
      setCalledLetters([]);
      setAuctionValue(15);
      setAuctionLocked(false);
      setLetterCounter(15);
      setRevealed(false);
      setWrongLetter(null);
      setGuessTimerEndAt(0);
      setTimerPhase('none');
      setStep(0);
      setWinningTeamIndex(null);
      setScoreAwarded(false);
      setShowError(false);
      setShowSuccess(false);
      return;
    }

    // Arrow navigation for reveal steps:
    // Step 1: appare l’immagine di sfondo “sfondo_box4_orologi_tempo.jpg”
    // Step 2: appare il riquadro con punti e/o bonus (grande e centrale, poi si sposterà nella posizione attuale)
    // Step 3: appare l’immagine di sfondo propria della frase
    // Step 4: appare la frase indizio
    // Step 5: appare tutto il resto (lettere e numeri asta)
    if (step < 5) {
      if (e.key === 'ArrowRight') {
        setStep(prev => prev + 1);
        return;
      }
      if (e.key === 'ArrowLeft') {
        if (step > 0 && !auctionLocked) {
          setStep(prev => prev - 1);
          return;
        }
      }
    }

    // Step 5+: Asta a ribasso a scalare da sx verso dx (15 -> 1) con le freccette
    if (step >= 5 && !auctionLocked) {
      // Freccia Destra o Freccia Giù: scala da 15 verso 1 (da sinistra verso destra)
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        setAuctionValue(prev => Math.max(1, prev - 1));
        return;
      }

      // Freccia Su: risale da 1 verso 15 (da destra verso sinistra)
      if (e.key === 'ArrowUp') {
        setAuctionValue(prev => Math.min(15, prev + 1));
        return;
      }
      if (e.key === 'ArrowLeft') {
        if (auctionValue < 15) {
          setAuctionValue(prev => Math.min(15, prev + 1));
        } else {
          // Se siamo già a 15, Freccia Sinistra permette di tornare indietro allo Step 4
          setStep(4);
        }
        return;
      }

      // Invio: blocca l'offerta corrente e apre il modale di aggiudicazione squadra per il Relatore
      if (e.key === 'Enter') {
        setAuctionLocked(true);
        setLetterCounter(auctionValue);
        setStep(6);
        playHammerSound();
        return;
      }
    }

    // Scoring controls (Enter for victory, \ for error)
    if (auctionLocked && winningTeamIndex !== null && !revealed) {
      if (e.key === 'Enter') {
        handleCorrectGuess();
        return;
      }

      if (e.key === '\\' || e.key === '|') {
        handleWrongGuess();
        return;
      }
    }

    // Guessed letter (only in Step 7)
    if (step === 7 && !revealed) {
      const key = e.key.toUpperCase();
      if (key.length === 1 && /[A-Z]/.test(key)) {
        processLetter(key);
      }
    }
  }, [targetTokens, phrase.lettereVisibili, revealed, auctionLocked, step, auctionValue, winningTeamIndex, processLetter, setTokens, setCalledLetters, setLetterCounter, setAuctionValue, setAuctionLocked, setRevealed, setWrongLetter, setGuessTimerEndAt, setTimerPhase, setStep, setWinningTeamIndex, setScoreAwarded, setShowError, setShowSuccess, handleCorrectGuess, handleWrongGuess, playHammerSound]);

  useEffect(() => {
    if (!interactive) return;
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown, interactive]);

  // Group tokens into words for wrapping
  const words: string[][] = [];
  let currentWord: string[] = [];
  const displayTokens = revealAll ? targetTokens : tokens;
  displayTokens.forEach((t) => {
    if (t === ' ') {
      if (currentWord.length > 0) words.push(currentWord);
      words.push([' ']);
      currentWord = [];
    } else {
      currentWord.push(t);
    }
  });
  if (currentWord.length > 0) words.push(currentWord);

  const auctionSteps = [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
  const timerRadius = 54;
  const timerCircumference = 2 * Math.PI * timerRadius;
  const effectiveTimerPhase: 'letter' | 'final' =
    timerPhase === 'final'
      ? 'final'
      : timerPhase === 'letter'
        ? 'letter'
        : letterCounter === 0
          ? 'final'
          : 'letter';
  const activeTimerDuration =
    effectiveTimerPhase === 'final'
      ? FINAL_ANSWER_TIMER_SECONDS
      : LETTER_TIMER_SECONDS;
  const currentLetterStep = Math.min(
    auctionValue,
    Math.max(1, auctionValue - letterCounter + 1)
  );
  const timerProgress = guessTimerEndAt > 0 ? Math.min(1, Math.max(0, timerDisplay / activeTimerDuration)) : 0;
  const timerStrokeOffset = timerCircumference * (1 - timerProgress);
  const isTimerExpired = guessTimerEndAt > 0 && timerDisplay <= 0;
  const showGuessTimer = auctionLocked && winningTeamIndex !== null && step === 7 && !revealed && guessTimerEndAt > 0;

  const showClockSfondo = step >= 1 || revealAll;
  const showBonusAndPoints = step >= 2 || revealAll;
  const isBonusBigCenter = step === 2 && !revealAll;
  const hasCustomPhraseSfondo = Boolean(
    phrase.sfondo && !phrase.sfondo.toLowerCase().includes('sfondo_box4_orologi_tempo')
  );
  const showPhraseSfondo = (step >= 3 || revealAll) && hasCustomPhraseSfondo;
  const showIndizio = step >= 4 || revealAll;
  const showFraseAndAsta = step >= 5 || revealAll;

  const rawP = (phrase as any).punti;
  const pts = (rawP !== undefined && rawP !== null && rawP !== '') ? (Number(rawP) || 0) : 0;
  const hasBonus = Boolean(phrase.bonus && typeof phrase.bonus === 'string' && phrase.bonus.trim() !== '');
  const hasPoints = pts > 0;

  return (
    <div 
      key={`${slideId}_p${phraseIndex}`}
      data-asset-refresh={assetRefresh} 
      className={`relative w-full min-h-screen bg-black text-white flex items-center justify-center overflow-hidden select-none transition-transform duration-100 ${showError ? 'animate-shake' : ''}`} 
    >
      {/* Sfondo Base Orologi (Step >= 1) — immagine originale intatta; allo Step 3+ arretra con un leggero depth-of-field per staccare la foto della domanda */}
      {showClockSfondo && (
        <div className={`absolute inset-0 overflow-hidden pointer-events-none z-0 ${revealAll ? '' : 'animate-fade-in'}`}>
          <div
            className="absolute inset-0 bg-cover bg-center transition-[filter,transform] duration-700 ease-out"
            style={{
              backgroundImage: `linear-gradient(rgba(0,0,0,0.30), rgba(0,0,0,0.45)), url("${assetUrl('/Icone/sfondi/sfondo_box4_orologi_tempo.jpg')}")`,
              filter: showPhraseSfondo ? 'blur(3px) brightness(0.80) saturate(0.94)' : 'none',
              transform: showPhraseSfondo ? 'scale(1.02)' : 'scale(1)',
            }}
          />
        </div>
      )}

      {/* Sfondo proprio della frase (Step >= 3): portale vellutato con alone scuro, sfumatura stretta definita e filo oro traslucido coerente con il Box 4 */}
      {showPhraseSfondo && phrase.sfondo && (() => {
        const isDante = phraseIndex === 6 ||
          (typeof phrase.testo === 'string' && phrase.testo.toUpperCase().includes('DANTE')) ||
          (typeof phrase.sfondo === 'string' && phrase.sfondo.toLowerCase().includes('dante'));

        // Leggero velo adattivo: foto nitida e brillante allo Step 3-4, leggermente più contrastata allo Step 5 per la leggibilità del tabellone
        const baseOverlayGradient = isDante
          ? 'linear-gradient(180deg, rgba(6,4,12,0.10) 0%, rgba(6,4,12,0.00) 28%, rgba(6,4,12,0.04) 76%, rgba(6,4,12,0.22) 100%)'
          : 'linear-gradient(180deg, rgba(6,4,12,0.16) 0%, rgba(6,4,12,0.02) 24%, rgba(6,4,12,0.04) 74%, rgba(6,4,12,0.28) 100%)';

        const gameplayScrimGradient = isDante
          ? 'linear-gradient(180deg, rgba(6,4,12,0.18) 0%, rgba(6,4,12,0.08) 32%, rgba(6,4,12,0.10) 70%, rgba(6,4,12,0.22) 100%)'
          : 'linear-gradient(180deg, rgba(6,4,12,0.24) 0%, rgba(6,4,12,0.12) 30%, rgba(6,4,12,0.14) 70%, rgba(6,4,12,0.28) 100%)';

        // Sfumatura perimetrale calibrata (~4% sui lati): l'immagine resta ben definita e dissolve nel fondo scuro vellutato senza mai mischiarsi con gli orologi
        const horizontalEdgeMask =
          'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.55) 1.2%, rgba(0,0,0,0.92) 2.6%, black 4.2%, black 95.8%, rgba(0,0,0,0.92) 97.4%, rgba(0,0,0,0.55) 98.8%, transparent 100%)';
        const verticalEdgeMask =
          'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.55) 1.8%, rgba(0,0,0,0.92) 3.8%, black 5.6%, black 94.4%, rgba(0,0,0,0.92) 96.2%, rgba(0,0,0,0.55) 98.2%, transparent 100%)';
        const combinedMask = `${horizontalEdgeMask}, ${verticalEdgeMask}`;

        return (
          <div
            className={`absolute inset-x-[4.8%] inset-y-[4.6%] rounded-[28px] pointer-events-none z-0 ${
              revealAll ? '' : 'animate-box4-photo-reveal'
            }`}
            style={{
              backgroundColor: 'rgba(7, 5, 14, 0.94)',
              boxShadow:
                '0 28px 85px 22px rgba(4, 3, 10, 0.92), 0 0 60px 16px rgba(7, 5, 14, 0.85), 0 0 38px 2px rgba(245, 178, 66, 0.16)',
            }}
          >
            {/* Foto della domanda con sfumatura vellutata interna (zero double-exposure con lo sfondo) */}
            <div
              className="absolute inset-[2px] rounded-[26px] bg-cover bg-center"
              style={{
                backgroundImage: `${baseOverlayGradient}, url("${assetUrl(phrase.sfondo)}")`,
                maskImage: combinedMask,
                maskComposite: 'intersect',
                WebkitMaskImage: combinedMask,
                WebkitMaskComposite: 'source-in',
              }}
            />

            {/* Velo di leggibilità progressivo allo Step 5 (tabellone + asta) */}
            <div
              className={`absolute inset-[2px] rounded-[26px] transition-opacity duration-500 ease-out ${
                showFraseAndAsta ? 'opacity-100' : 'opacity-0'
              }`}
              style={{
                backgroundImage: gameplayScrimGradient,
              }}
            />

            {/* Profilo caldo traslucido + leggera vignettatura interna coerente con gli orologi dorati del Box 4 */}
            <div
              className="absolute inset-0 rounded-[28px]"
              style={{
                border: '1px solid rgba(251, 191, 36, 0.28)',
                boxShadow:
                  'inset 0 1px 0 0 rgba(254, 243, 199, 0.16), inset 0 0 28px 4px rgba(6, 4, 14, 0.42)',
              }}
            />
          </div>
        );
      })()}

      {/* Overlay Errore (Sfondo Rosso + X Gigante) */}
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

      {/* Overlay Risposta Esatta (Illuminazione Verde) */}
      {showSuccess && (
        <div className="absolute inset-0 z-[100] pointer-events-none flex items-center justify-center">
          <div className="absolute inset-0 animate-flash-green" />
        </div>
      )}

      {/* Visual gavel style sheets */}
      <style>{`
        @keyframes gavel-strike {
          0% { transform: rotate(-35deg); }
          15% { transform: rotate(3deg); }
          30% { transform: rotate(0deg); }
          100% { transform: rotate(-35deg); }
        }
        .animate-gavel-strike {
          animation: gavel-strike 0.35s ease-out;
          transform-origin: 35px 100px;
        }
        @keyframes ring-expand {
          0% { transform: scale(0.5); opacity: 0; }
          30% { transform: scale(1); opacity: 0.8; }
          100% { transform: scale(2.2); opacity: 0; }
        }
        .animate-ring-expand {
          animation: ring-expand 0.35s ease-out;
        }
        @keyframes counter-pop {
          0% { transform: scale(1); }
          40% { transform: scale(1.12); }
          100% { transform: scale(1); }
        }
        .animate-counter-pop {
          animation: counter-pop 0.35s ease-out;
        }
        @keyframes wrong-letter-shake {
          0%, 100% { transform: scale(1) rotate(0deg); }
          20% { transform: scale(1.08) rotate(-4deg); }
          40% { transform: scale(1.08) rotate(4deg); }
          60% { transform: scale(1.05) rotate(-2deg); }
          80% { transform: scale(1.05) rotate(2deg); }
        }
        .animate-wrong-letter {
          animation: wrong-letter-shake 0.5s ease-out;
        }
        @keyframes team-blink {
          0%, 100% { opacity: 1; transform: scale(1.05); }
          50% { opacity: 0.4; transform: scale(0.98); }
        }
        .animate-team-blink {
          animation: team-blink 0.8s ease-in-out infinite;
        }
        @keyframes box4-photo-reveal {
          0% { opacity: 0; transform: scale(0.975); }
          100% { opacity: 1; transform: scale(1); }
        }
        .animate-box4-photo-reveal {
          animation: box4-photo-reveal 0.65s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
      `}</style>

      {/* Lettera sbagliata — overlay con suono errore */}
      {wrongLetter && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
          <div className="animate-wrong-letter relative w-[120px] h-[120px] rounded-2xl border-4 border-red-500 bg-red-950/90 shadow-[0_0_40px_rgba(239,68,68,0.6)] flex items-center justify-center">
            <span className="text-6xl font-black text-red-200 select-none">{wrongLetter}</span>
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-[85%] h-1.5 bg-red-500 rounded-full rotate-[-35deg] shadow-[0_0_8px_rgba(239,68,68,0.8)]" />
            </div>
          </div>
        </div>
      )}

      {/* Team selection modal overlay for Step 6 (Presenter/Relatore only) */}
      {isPresenter && step === 6 && winningTeamIndex === null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md">
          <div className="bg-zinc-900 border-2 border-amber-500 rounded-3xl p-8 max-w-lg w-full text-center shadow-2xl animate-zoom-in">
            <h2 className="text-2xl font-black text-yellow-400 uppercase tracking-wide mb-6">
              Aggiudicazione Asta
            </h2>
            <p className="text-sm text-slate-300 mb-6">
              Seleziona la squadra che si è aggiudicata l'asta a <strong className="text-white">{auctionValue} lettere</strong>:
            </p>
            <div className="grid grid-cols-1 gap-4">
              {teamNames.map((name, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setWinningTeamIndex(idx);
                    setStep(7);
                    setTimerPhase('letter');
                    setGuessTimerEndAt(Date.now() + LETTER_TIMER_SECONDS * 1000);
                    playHammerSound();
                  }}
                  className={`py-4 rounded-xl text-lg font-black text-white uppercase tracking-wider border shadow-lg transition-all transform hover:scale-[1.02] active:scale-[0.97] cursor-pointer
                    ${idx === 0 ? 'bg-red-700 hover:bg-red-600 border-red-500 hover:shadow-red-600/30' : ''}
                    ${idx === 1 ? 'bg-blue-700 hover:bg-blue-600 border-blue-500 hover:shadow-blue-600/30' : ''}
                    ${idx === 2 ? 'bg-emerald-700 hover:bg-emerald-600 border-emerald-500 hover:shadow-emerald-600/30' : ''}
                  `}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Frame 16:9 viewport wrapper */}
      <div className="relative z-10 w-full max-w-[1920px] aspect-[16/9] flex flex-col items-center justify-center px-10 py-6">
        
        {/* Header Title Banner */}
        {showFraseAndAsta && (
          <div className="text-center mt-10 mb-[1%] animate-fade-in">
            <span className="px-4 py-1 text-xs font-black bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-full tracking-widest uppercase mb-2 inline-block">
              BOX 4 — ASTA A RIBASSO
            </span>
            <h1 className="text-[clamp(24px,3.2vw,56px)] font-black text-yellow-400 tracking-tight uppercase drop-shadow-[0_2px_15px_rgba(234,179,8,0.4)]">
              INDOVINA LA FRASE
            </h1>
          </div>
        )}

        {/* Banner Squadra Aggiudicataria dopo selezione Relatore */}
        {showFraseAndAsta && winningTeamIndex !== null && (
          <div className="text-center mb-3 animate-team-blink">
            <span
              className={`px-6 py-2 rounded-xl text-lg font-black uppercase tracking-wider text-white border shadow-lg inline-block
                ${winningTeamIndex === 0 ? 'bg-red-600 border-red-400 shadow-red-900/50' : ''}
                ${winningTeamIndex === 1 ? 'bg-blue-600 border-blue-400 shadow-blue-900/50' : ''}
                ${winningTeamIndex === 2 ? 'bg-emerald-600 border-emerald-400 shadow-emerald-900/50' : ''}
              `}
            >
              ASTA AGGIUDICATA A: {teamNames[winningTeamIndex]}
            </span>
          </div>
        )}

        <div className="flex-grow" />

        {/* Phrase Display Grid (Renderizzata SOLO a step >= 4) */}
        {showFraseAndAsta && (
          <div className="flex flex-wrap justify-center gap-x-[1.6%] gap-y-[1.6vw] max-w-[95%] px-10 py-8 rounded-3xl bg-black/50 backdrop-blur-sm mb-4 min-h-[180px] items-center animate-zoom-in">
            {words.map((word, wIdx) => (
              <div key={wIdx} className="flex gap-[0.3vw]">
                {word.map((t, tIdx) => (
                  t === ' ' ? (
                    <div key={tIdx} className="w-[2.2vw]" />
                  ) : (
                    <div 
                      key={tIdx} 
                      className={`w-[clamp(42px,3.8vw,96px)] h-[clamp(60px,5.6vw,136px)] border-[5px] rounded-xl flex items-center justify-center text-[clamp(24px,3.2vw,68px)] font-black shadow-2xl transition-all duration-300
                        ${t === '_' 
                          ? 'bg-blue-950/40 border-blue-600/30 text-transparent shadow-black/40' 
                          : 'bg-gradient-to-b from-blue-900 to-indigo-950 border-blue-400 text-white shadow-blue-950/50 scale-105 animate-zoom-in'
                        }`}
                    >
                      {t === '_' ? '' : t}
                    </div>
                  )
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Called Letters list + reveal/error buttons */}
        {showFraseAndAsta && (
          <div className="flex items-center justify-center gap-4 mb-4 flex-wrap animate-fade-in">
            {calledLetters.length > 0 && (
              <div className="flex items-center gap-2 bg-zinc-900/60 border border-white/5 px-4 py-1.5 rounded-full text-xs">
                <span className="text-zinc-500 font-bold uppercase tracking-wider text-[10px]">Lettere Chiamate:</span>
                <div className="flex gap-1.5">
                  {calledLetters.map((l) => {
                    const isCons = /[B-DF-HJ-NP-TV-Z]/.test(l);
                    return (
                      <span
                        key={l}
                        className={`w-5 h-5 flex items-center justify-center rounded font-black text-[10px] select-none
                          ${isCons ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'}`}
                      >
                        {l}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
            {isPresenter && interactive && !revealed && (
              <div className="flex gap-4">
                <button
                  type="button"
                  onClick={handleCorrectGuess}
                  className="px-5 py-2 rounded-full text-xs font-black uppercase tracking-wider bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/35 hover:text-white transition-all shadow-lg hover:shadow-emerald-900/30 cursor-pointer active:scale-[0.97]"
                >
                  Scopri soluzione (Vittoria) [Invio]
                </button>
                {winningTeamIndex !== null && (
                  <button
                    type="button"
                    onClick={handleWrongGuess}
                    className="px-5 py-2 rounded-full text-xs font-black uppercase tracking-wider bg-red-600/20 border border-red-500/40 text-red-300 hover:bg-red-600/35 hover:text-white transition-all shadow-lg hover:shadow-red-900/30 cursor-pointer active:scale-[0.97]"
                  >
                    Errore ( \ )
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex-grow" />

        {/* Descending Auction Bar */}
        {showFraseAndAsta && (
          <div className="w-[90%] max-w-[1200px] mb-6 animate-zoom-in">
            <div className="grid gap-2.5 w-full" style={{ gridTemplateColumns: 'repeat(15, minmax(0, 1fr))' }}>
              {auctionSteps.map((stepNum) => {
                const isActive = auctionValue === stepNum;
                const isWinningBid = auctionLocked && isActive;
                return (
                  <button
                    key={stepNum}
                    disabled={!isPresenter || !interactive || auctionLocked || !showFraseAndAsta}
                    onClick={() => {
                      if (!isPresenter || !interactive || auctionLocked || !showFraseAndAsta) return;
                      setAuctionValue(stepNum);
                      setLetterCounter(stepNum);
                      setAuctionLocked(true);
                      setStep(6);
                      playHammerSound();
                    }}
                    className={`relative py-3 rounded-xl border flex flex-col items-center justify-center transition-all duration-300 select-none cursor-pointer
                      ${isWinningBid
                        ? 'bg-gradient-to-b from-emerald-400 to-green-500 border-green-300 ring-4 ring-green-400/50 text-black scale-110 z-10 shadow-[0_0_20px_rgba(34,197,94,0.7)]'
                        : isActive
                          ? 'bg-gradient-to-b from-amber-400 to-yellow-500 border-yellow-300 ring-4 ring-yellow-400/50 text-black scale-110 z-10 shadow-[0_0_20px_rgba(234,179,8,0.7)]'
                          : auctionLocked
                            ? 'bg-zinc-950/60 border-zinc-800/60 text-zinc-600 cursor-not-allowed opacity-50'
                            : 'bg-zinc-900/80 border-zinc-700/80 hover:border-zinc-500 text-zinc-400 hover:text-white hover:bg-zinc-800'
                      }`}
                  >
                    <span className="text-2xl font-black">{stepNum}</span>
                    {isActive && !auctionLocked && (
                      <span className="absolute -top-3 text-[9px] font-black bg-black text-amber-400 px-2 py-0.5 rounded-full uppercase tracking-wider border border-amber-400 animate-pulse">
                        OFFERTA
                      </span>
                    )}
                    {isWinningBid && (
                      <span className="absolute -top-3 text-[9px] font-black bg-black text-emerald-400 px-2 py-0.5 rounded-full uppercase tracking-wider border border-emerald-400">
                        AGGIUDICATA
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Auction Dashboard Panel — in basso a sinistra in modo assoluto, compatto e rimpicciolito */}
        {showFraseAndAsta && (
          <div className="absolute bottom-6 left-10 flex flex-col items-center bg-zinc-950/80 border border-white/10 rounded-2xl p-4 shadow-2xl backdrop-blur-md z-20 animate-zoom-in">
            <div className="flex items-center gap-6">
              
              {/* Letter counter (rimpicciolito, w-20 h-20) — appare dopo l'aggiudicazione */}
              {auctionLocked && (
                <div className="flex flex-col items-center animate-fade-in">
                  <span className="text-[9px] font-black uppercase tracking-wider text-indigo-400 mb-1.5">
                    Lettere
                  </span>
                  <div className="relative">
                    <div
                      key={letterCounter}
                      className={`relative w-[80px] h-[80px] rounded-xl border-2 flex flex-col items-center justify-center shadow-lg animate-counter-pop
                        ${letterCounter === 0
                          ? 'bg-gradient-to-b from-zinc-800 to-zinc-950 border-zinc-600 text-zinc-500'
                          : 'bg-gradient-to-b from-indigo-600 to-blue-950 border-indigo-300 text-white shadow-indigo-950/60'
                        }`}
                    >
                      <span className="text-4xl font-black leading-none drop-shadow-lg tabular-nums">
                        {letterCounter}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Animated Auction Gavel (SVG rimpicciolito) */}
              <div className="flex flex-col items-center justify-center relative py-1">
                <svg width="110" height="75" viewBox="0 0 200 150" className="overflow-visible select-none pointer-events-none">
                  {/* 3D Sound Block / Base */}
                  <ellipse cx="125" cy="128" rx="40" ry="12" fill="#3d1a03" />
                  <rect x="85" y="120" width="80" height="8" fill="#3d1a03" />
                  {/* Top face of base */}
                  <ellipse cx="125" cy="120" rx="40" ry="12" fill="#78350f" stroke="#fbbf24" strokeWidth="2.5" />
                  
                  {/* Shockwave ripple ring */}
                  {strikeActive && (
                    <ellipse 
                      cx="125" 
                      cy="120" 
                      rx="40" 
                      ry="12" 
                      fill="none" 
                      stroke="#fbbf24" 
                      strokeWidth="3.5" 
                      className="animate-ring-expand" 
                      style={{ transformOrigin: '125px 120px' }} 
                    />
                  )}

                  {/* Martelletto (Gavel) */}
                  <g 
                    className={strikeActive ? "animate-gavel-strike" : ""} 
                    style={{ 
                      transformOrigin: "35px 100px", 
                      transform: strikeActive ? "rotate(0deg)" : "rotate(-35deg)",
                      transition: "transform 0.12s ease-out"
                    }}
                  >
                    {/* Wooden handle */}
                    <line x1="35" y1="100" x2="125" y2="100" stroke="#92400e" strokeWidth="7" strokeLinecap="round" />
                    {/* Leather Grip */}
                    <line x1="35" y1="100" x2="65" y2="100" stroke="#451a03" strokeWidth="9" strokeLinecap="round" />
                    
                    {/* Joint accent pin */}
                    <circle cx="125" cy="100" r="4.5" fill="#fbbf24" />

                    {/* Gavel Head (Vertical Barrel) */}
                    <g transform="translate(125, 100)">
                      {/* Cylinder head body */}
                      <rect x="-10" y="-20" width="20" height="40" rx="3" fill="#78350f" stroke="#fbbf24" strokeWidth="1.5" />
                      {/* Top barrel face */}
                      <ellipse cx="0" cy="-20" rx="10" ry="3.5" fill="#451a03" stroke="#fbbf24" strokeWidth="1" />
                      {/* Bottom barrel face */}
                      <ellipse cx="0" cy="20" rx="10" ry="3.5" fill="#78350f" stroke="#fbbf24" strokeWidth="1" />
                      {/* Decorative Gold band */}
                      <rect x="-10" y="-3" width="20" height="6" fill="#fbbf24" />
                    </g>
                  </g>
                </svg>
                
                {/* Status badge (rimpicciolito) */}
                <div className={`absolute -bottom-4 px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-wider border whitespace-nowrap z-10
                  ${auctionLocked
                    ? 'bg-emerald-400/10 border-emerald-400/30 text-emerald-400'
                    : 'bg-yellow-400/10 border-yellow-400/30 text-yellow-400 animate-pulse'
                  }`}
                >
                  {auctionLocked ? `${auctionValue} Lettere` : `Offerta: ${auctionValue}`}
                </div>
              </div>

            </div>
          </div>
        )}

        {/* Clue Box (visible if step >= 4 or revealAll) */}
        {showIndizio && (
          <div className="flex flex-col items-center gap-4 mt-2">
            {/* Clue Box */}
            <div className="bg-zinc-950/90 border-2 border-amber-500/50 rounded-2xl px-8 py-4 shadow-2xl backdrop-blur-md text-center max-w-[800px] animate-fade-in mb-2">
              <span className="text-[10px] font-black uppercase tracking-[0.25em] text-amber-500 mb-1 block">
                INDIZIO MISTERIOSO
              </span>
              <p className="text-[clamp(18px,2vw,36px)] font-bold text-white tracking-wide leading-snug">
                {phrase.indizio || 'Nessun indizio inserito'}
              </p>
            </div>
          </div>
        )}

        <div className="flex-grow" />

        {/* Bonus e Punti (Step 2: grande e centrale, Step 3+: nella posizione attuale in basso a destra) */}
        {(hasBonus || hasPoints) && (
          <div 
            className={`absolute z-30 flex items-center gap-5 transition-all duration-700 ease-in-out select-none
              ${!showBonusAndPoints
                ? 'opacity-0 pointer-events-none scale-50 bottom-1/2 right-1/2 translate-x-1/2 translate-y-1/2'
                : isBonusBigCenter
                  ? 'opacity-100 bottom-1/2 right-1/2 translate-x-1/2 translate-y-1/2 scale-[1.75] sm:scale-[2.1] drop-shadow-[0_0_50px_rgba(234,179,8,0.5)]'
                  : 'opacity-100 bottom-6 right-10 translate-x-0 translate-y-0 scale-100 drop-shadow-none'
              }`}
          >
            {hasBonus && (
              <div className="bg-zinc-950/90 border-2 border-amber-500/40 rounded-2xl p-3 flex flex-col items-center justify-center shadow-2xl backdrop-blur-md w-24 h-24 transition-all duration-500">
                <span className="text-[9px] font-black text-indigo-400 uppercase tracking-widest mb-1.5">BONUS</span>
                <span className="text-3xl animate-pulse">{getBonusDisplayEmoji(phrase.bonus || '')}</span>
              </div>
            )}
            {hasPoints && (
              <div className="bg-zinc-950/90 border-2 border-amber-500/40 rounded-2xl p-3 flex flex-col items-center justify-center shadow-2xl backdrop-blur-md min-w-[100px] h-24 px-4 transition-all duration-500">
                <span className="text-[9px] font-black text-emerald-400 uppercase tracking-widest mb-1.5">PUNTI</span>
                <span className="text-3xl font-black text-white tabular-nums drop-shadow-md">
                  {pts.toLocaleString('it-IT')}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Large Round Timer in alto a destra (7s per ogni lettera conquistata + 10s finali per la risposta) */}
        {showGuessTimer && (() => {
          const isFinalPhase = effectiveTimerPhase === 'final';
          const urgentThreshold = isFinalPhase ? 3 : 2;
          const isUrgent = isTimerExpired || timerDisplay <= urgentThreshold;
          const isPulse = isTimerExpired || timerDisplay <= 2;
          const strokeColor = isUrgent
            ? 'rgb(239 68 68)'
            : isFinalPhase
              ? 'rgb(52 211 153)'
              : 'rgb(251 191 36)';
          const glowColor = isUrgent
            ? 'rgba(239,68,68,0.75)'
            : isFinalPhase
              ? 'rgba(52,211,153,0.7)'
              : 'rgba(251,191,36,0.7)';
          const borderColorClass = isUrgent
            ? 'border-red-500/70'
            : isFinalPhase
              ? 'border-emerald-400/70'
              : 'border-amber-400/60';
          const textColorClass = isUrgent
            ? 'text-red-400'
            : isFinalPhase
              ? 'text-emerald-300'
              : 'text-amber-300';
          const subTextColorClass = isUrgent
            ? 'text-red-400/80'
            : isFinalPhase
              ? 'text-emerald-300/70'
              : 'text-amber-300/60';
          const timerLabel = isFinalPhase
            ? 'RISPOSTA FINALE'
            : `LETTERA ${currentLetterStep}/${auctionValue}`;
          return (
            <div className="absolute top-6 right-10 flex flex-col items-center gap-1.5 z-30 animate-fade-in">
              <div
                className={`flex flex-col items-center justify-center bg-zinc-950/90 border-2 p-4 rounded-3xl shadow-2xl backdrop-blur-md w-[150px] h-[150px] transition-colors ${borderColorClass} ${isPulse ? 'animate-pulse' : ''}`}
              >
                <span className={`text-[9px] font-black uppercase tracking-widest mb-1.5 text-center leading-tight ${textColorClass}`}>
                  {timerLabel}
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
                      strokeDashoffset={timerStrokeOffset}
                      className="transition-[stroke-dashoffset] duration-100 ease-linear"
                      style={{ filter: `drop-shadow(0 0 8px ${glowColor})` }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className={`text-3xl font-black tabular-nums leading-none ${textColorClass}`}>
                      {isTimerExpired ? 0 : Math.ceil(timerDisplay)}
                    </span>
                    <span className={`text-[8px] font-black uppercase tracking-wider mt-0.5 ${subTextColorClass}`}>
                      {isTimerExpired ? 'SCADUTO' : 'sec'}
                    </span>
                  </div>
                </div>
              </div>
              {isPresenter && interactive && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTimerPhase(effectiveTimerPhase);
                      setGuessTimerEndAt(Date.now() + activeTimerDuration * 1000);
                    }}
                    className={`px-2.5 py-1 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border text-[10px] font-black uppercase cursor-pointer shadow-lg transition-all active:scale-95 ${
                      isFinalPhase
                        ? 'border-emerald-400/50 text-emerald-300'
                        : 'border-amber-400/50 text-amber-300'
                    }`}
                    title={`Riavvia il timer da ${activeTimerDuration} secondi`}
                  >
                    ↺ {activeTimerDuration}s
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGuessTimerEndAt(0);
                      setTimerPhase('none');
                    }}
                    className="px-2.5 py-1 rounded-full bg-zinc-900/90 hover:bg-red-900/90 border border-red-500/50 text-red-300 text-[10px] font-black uppercase cursor-pointer shadow-lg transition-all active:scale-95"
                    title="Ferma e nascondi il timer"
                  >
                    ⏹
                  </button>
                </div>
              )}
            </div>
          );
        })()}
        {!showGuessTimer && isPresenter && interactive && auctionLocked && winningTeamIndex !== null && step === 7 && !revealed && (
          <button
            type="button"
            onClick={() => {
              const phase = letterCounter === 0 ? 'final' : 'letter';
              const dur = phase === 'final' ? FINAL_ANSWER_TIMER_SECONDS : LETTER_TIMER_SECONDS;
              setTimerPhase(phase);
              setGuessTimerEndAt(Date.now() + dur * 1000);
            }}
            className={`absolute top-6 right-10 z-30 px-3.5 py-2 rounded-full bg-zinc-950/90 border-2 text-xs font-black uppercase tracking-wider shadow-xl cursor-pointer transition-all active:scale-95 ${
              letterCounter === 0
                ? 'hover:bg-emerald-500 hover:text-zinc-950 border-emerald-400/60 text-emerald-300'
                : 'hover:bg-amber-500 hover:text-zinc-950 border-amber-400/60 text-amber-300'
            }`}
            title={
              letterCounter === 0
                ? 'Avvia il timer conclusivo da 10 secondi per la risposta'
                : 'Avvia il timer da 7 secondi per la lettera'
            }
          >
            {letterCounter === 0 ? '⏱ Avvia 10s' : '⏱ Avvia 7s'}
          </button>
        )}

      </div>
    </div>
  );
};

export default FraseConTempo_Board;
