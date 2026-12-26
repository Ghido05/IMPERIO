import React, { useState, useEffect, useRef, useMemo } from "react";
import { useGameData } from './context/GameDataContext';
import { assetUrl, assetUrlCss } from './lib/assetUrl';
import { useSyncedState } from './hooks/useSyncedState';
import { useScores } from './context/ScoreContext';
import { sendSerialReset } from './lib/webSerial';
import AutoFitText from './components/AutoFitText';
import { playTeamBookingSound } from './lib/teamBookingSound';
import { box2SuspenseSoundFX } from './lib/box2SuspenseSoundFX';

// ============================================================================
// Gioco 2 - IMMAGINE: Logica a Step con Rivelazione Griglia e Indizi
// ============================================================================

const GameBoard = ({ interactive = true, revealAll = false, isPresenter = false }: { interactive?: boolean; revealAll?: boolean; isPresenter?: boolean }): React.JSX.Element => {
  const gameData = useGameData();
  if (!gameData) return <div className="text-white flex items-center justify-center w-full h-full">In attesa di dati...</div>;

  const slideId = gameData.slideId ?? 'sandbox';

  const [step, setStep] = useSyncedState(`playstate_${slideId}_step`, 0);
  const [isAutoAdvancing, setIsAutoAdvancing] = useSyncedState(`playstate_${slideId}_auto`, false);
  const [showError, setShowError] = useSyncedState<boolean>(`playstate_${slideId}_show_error`, false);
  const prevShowErrorRef = useRef<boolean>(showError);
  const lastKeyTimeRef = useRef<number>(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastPlayedStepRef = useRef<number>(step);
  const [assetRefresh, setAssetRefresh] = useState(0);

  const { addScore } = useScores();
  const [syncedTeamNames] = useSyncedState<string[] | null>('playstate_team_names', null);
  const [fallbackTeamNames, setFallbackTeamNames] = useState<string[]>(['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3']);
  const teamNames =
    (Array.isArray(syncedTeamNames) && syncedTeamNames.length === 3 ? syncedTeamNames : null) ||
    fallbackTeamNames;

  useEffect(() => {
    const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed?.punteggi?.nomiSquadre) {
          setFallbackTeamNames(parsed.punteggi.nomiSquadre);
        }
      } catch {}
    }
  }, []);

  const [assignedTeam, setAssignedTeam] = useSyncedState<number | null>(`playstate_${slideId}_assigned_team`, null);
  const [bookedTeam, setBookedTeam] = useSyncedState<number | null>(`playstate_${slideId}_booked_team`, null);
  const [lockedStep, setLockedStep] = useSyncedState<number | null>(`playstate_${slideId}_locked_step`, null);
  const [excludedTeams, setExcludedTeams] = useSyncedState<number[]>(`playstate_${slideId}_excluded_teams`, []);

  const stopCurrentAudio = React.useCallback(() => {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {}
    }
  }, []);

  // L'audio deve suonare SOLO dalla finestra del relatore o in sandbox, mai dalla finestra pubblico/squadre
  const isPresenterMode = useMemo(() => {
    if (isPresenter !== undefined && isPresenter !== false) return true;
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('sandbox') === 'true') return true;
    const mode = params.get('mode');
    if (mode === 'games' || mode === 'scores' || mode === 'broadcast' || mode === 'broadcast-hud' || mode === 'ipad' || mode === 'obs-remote') return false;
    return isPresenter || mode === 'presenter' || !mode;
  }, [isPresenter]);

  const canPlayAudio = interactive && isPresenterMode;

  // Transizione d'ingresso cinematica dalla spiegazione alla prima domanda
  const [showIntroTransition, setShowIntroTransition] = useState(() => {
    return slideId === 'box1_q1' || slideId.endsWith('_q1');
  });

  useEffect(() => {
    if (showIntroTransition) {
      const timer = setTimeout(() => {
        setShowIntroTransition(false);
      }, 1800);
      return () => clearTimeout(timer);
    }
  }, [showIntroTransition]);

  const getPointsForStep = (currentStep: number) => {
    if (currentStep <= 0) return 5000;
    if (currentStep >= 9) return 0;
    const group = Math.floor((currentStep - 1) / 2);
    return Math.max(1000, 5000 - group * 1000);
  };

  const displayedPoints = lockedStep !== null ? getPointsForStep(lockedStep) : getPointsForStep(step);

  const handleCorrectAnswer = (teamNum: number, autoAdvance = true) => {
    const pts = displayedPoints;
    addScore(teamNum - 1, pts);
    setAssignedTeam(teamNum);
    if (lockedStep === null) {
      setLockedStep(step);
    }
    setBookedTeam(null);
    // Svela la soluzione in automatico come se fosse stato premuto 'S'
    if (autoAdvance && step < MAX_STEP) {
      setIsAutoAdvancing(true);
    }
  };

  const handleWrongAnswer = (teamNum: number) => {
    if (canPlayAudio) box2SuspenseSoundFX.resume();
    setShowError(true);
    setBookedTeam(null);
    setLockedStep(null);
    setExcludedTeams(prev => {
      const current = prev || [];
      return current.includes(teamNum) ? current : [...current, teamNum];
    });
    sendSerialReset();
  };

  const handleManualBook = (teamNum: number) => {
    if (step >= MAX_STEP || isAutoAdvancing) return;
    if (assignedTeam !== null || bookedTeam !== null) return;
    if ((excludedTeams || []).includes(teamNum)) return;
    stopCurrentAudio();
    setBookedTeam(teamNum);
    if (lockedStep === null) {
      setLockedStep(step);
    }
    playTeamBookingSound();
  };

  const handleResetPoints = () => {
    if (assignedTeam !== null) {
      const pts = getPointsForStep(lockedStep ?? step);
      addScore(assignedTeam - 1, -pts);
      setAssignedTeam(null);
    }
    setLockedStep(null);
    setBookedTeam(null);
    setExcludedTeams([]);
    sendSerialReset();
  };

  const MAX_STEP = 9;

  // Generiamo l'ordine di rivelazione dei tasselli (pesato per svelare prima i bordi)
  const totalTiles = gameData.griglia.colonne * gameData.griglia.righe;
  const tileOrder = React.useMemo(() => {
    const cols = gameData.griglia.colonne;
    const rows = gameData.griglia.righe;
    
    // Seed deterministico: se presente nel JSON lo usiamo, altrimenti 42 come fallback stabile
    let seed: number = (gameData.griglia as any)?.seme ?? 42;
    
    // Generatore pseudo-casuale mulberry32 — identico all'anteprima nel setup
    const rand = () => {
      let t = (seed += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    
    // Controlliamo se esiste un punto focale definito nel JSON, altrimenti usiamo il centro perfetto
    const centerCol = (gameData.griglia as any)?.puntoFocale?.colonna !== undefined 
      ? (gameData.griglia as any).puntoFocale.colonna 
      : (cols - 1) / 2;
      
    const centerRow = (gameData.griglia as any)?.puntoFocale?.riga !== undefined 
      ? (gameData.griglia as any).puntoFocale.riga 
      : (rows - 1) / 2;
    
    // Massima distanza teorica dal punto focale agli angoli della griglia
    const maxDist = Math.max(
      Math.sqrt(Math.pow(0 - centerCol, 2) + Math.pow(0 - centerRow, 2)), // Angolo Top-Left
      Math.sqrt(Math.pow(cols - 1 - centerCol, 2) + Math.pow(0 - centerRow, 2)), // Angolo Top-Right
      Math.sqrt(Math.pow(0 - centerCol, 2) + Math.pow(rows - 1 - centerRow, 2)), // Angolo Bottom-Left
      Math.sqrt(Math.pow(cols - 1 - centerCol, 2) + Math.pow(rows - 1 - centerRow, 2)) // Angolo Bottom-Right
    );
    
    const tiles = Array.from({ length: totalTiles }, (_, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const dist = Math.sqrt(Math.pow(col - centerCol, 2) + Math.pow(row - centerRow, 2));
      
      // Normalizziamo (da 0 a 1, dove 1 è il bordo)
      const normalizedDist = dist / (maxDist || 1);
      
      // Diamo priorità ai bordi (70% peso alla distanza, 30% casuale deterministico)
      const weight = (normalizedDist * 0.7) + (rand() * 0.3);
      
      return { index: i, weight };
    });
    
    // Ordine decrescente: i più alti (bordi) vengono prima
    return tiles.sort((a, b) => b.weight - a.weight).map(t => t.index);
  }, [totalTiles, gameData.griglia.colonne, gameData.griglia.righe, (gameData.griglia as any)?.seme]);

  // Quanti tasselli rivelare per ogni step di svelamento griglia (diviso per 5 per lasciare l'ultimo 20% coperto fino alla soluzione)
  const tilesPerStep = Math.ceil(totalTiles / 5);

  // Gestione dell'animazione di errore (sincronizzata + suono X solo su Relatore/Sandbox)
  useEffect(() => {
    const wasError = prevShowErrorRef.current;
    prevShowErrorRef.current = showError;
    if (showError) {
      if (!wasError && canPlayAudio) {
        box2SuspenseSoundFX.playErrorReveal();
      }
      const timer = setTimeout(() => setShowError(false), 800);
      return () => clearTimeout(timer);
    }
  }, [showError, setShowError, canPlayAudio]);

  // Avanzamento automatico verso la soluzione
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (isAutoAdvancing) {
      if (step < MAX_STEP) {
        timer = setTimeout(() => {
          setStep(prev => prev + 1);
        }, 1000);
      } else {
        setIsAutoAdvancing(false);
      }
    }
    return () => clearTimeout(timer);
  }, [step, isAutoAdvancing]);

  // Ascolta il caricamento asincrono di IndexedDB
  useEffect(() => {
    const refresh = () => setAssetRefresh((value) => value + 1);
    window.addEventListener('idb-file-loaded', refresh);
    return () => window.removeEventListener('idb-file-loaded', refresh);
  }, []);

  // Inizializza l'audio se presente nel JSON
  useEffect(() => {
    if (!interactive) return;
    const audioPath = gameData.audio || (gameData as any).confermaAudio;
    if (audioPath) {
      const resolvedUrl = assetUrl(audioPath);
      if (resolvedUrl) {
        if (audioRef.current) {
          if (audioRef.current.src !== resolvedUrl) {
            audioRef.current.pause();
            audioRef.current = new Audio(resolvedUrl);
          }
        } else {
          audioRef.current = new Audio(resolvedUrl);
        }
      }
    }
  }, [gameData.audio, (gameData as any).confermaAudio, interactive, assetRefresh]);

  // Gestione dell'audio al cambio di step (riproduzione a step 9 solo se canPlayAudio)
  useEffect(() => {
    if (!canPlayAudio) {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
      }
      return;
    }

    const stepChanged = step !== lastPlayedStepRef.current;
    lastPlayedStepRef.current = step;

    // Se andiamo indietro o azzeriamo lo step, fermiamo l'audio
    if (step < 9 && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }

    // Se raggiungiamo lo step finale (soluzione) e lo step è cambiato, riproduciamo la traccia
    if (step === 9 && stepChanged) {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch(error => console.log('Autoplay soluzione intercettato dal browser:', error));
      } else {
        // Se non è pronto (caricamento asincrono IDB), proviamo a risolverlo e avviarlo al volo
        const audioPath = gameData.audio || (gameData as any).confermaAudio;
        if (audioPath) {
          const resolvedUrl = assetUrl(audioPath);
          if (resolvedUrl) {
            const newAudio = new Audio(resolvedUrl);
            audioRef.current = newAudio;
            newAudio.play().catch(error => console.log('Autoplay soluzione intercettato dal browser:', error));
          }
        }
      }
    }
  }, [step, canPlayAudio, gameData.audio, (gameData as any).confermaAudio]);

  useEffect(() => {
    if (!canPlayAudio && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
  }, [canPlayAudio]);

  // Quando una squadra si prenota (via buzzer fisico o tastiera) prima della soluzione, ferma subito l'audio in riproduzione
  useEffect(() => {
    if (bookedTeam !== null && step < MAX_STEP && !isAutoAdvancing) {
      stopCurrentAudio();
    }
  }, [bookedTeam, step, isAutoAdvancing, stopCurrentAudio]);

  // Salvaguardia anti-race: a soluzione già svelata (o in svelamento automatico) senza squadra assegnata,
  // annulla eventuali prenotazioni tardive così non si ferma l'audio soluzione né compare "0 pt"
  useEffect(() => {
    if (isPresenterMode && interactive && (step >= MAX_STEP || isAutoAdvancing) && bookedTeam !== null && assignedTeam === null) {
      setBookedTeam(null);
      if (lockedStep !== null && lockedStep >= MAX_STEP) {
        setLockedStep(null);
      }
    }
  }, [isPresenterMode, interactive, step, isAutoAdvancing, bookedTeam, assignedTeam, lockedStep, setBookedTeam, setLockedStep]);

  // Cleanup dell'audio all'unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  // Input da tastiera
  useEffect(() => {
    if (!interactive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAutoAdvancing) return;

      const now = Date.now();
      if (now - lastKeyTimeRef.current < 250) {
        return;
      }
      lastKeyTimeRef.current = now;

      // Se una squadra è prenotata:
      if (bookedTeam !== null && assignedTeam === null) {
        if (e.key === 'Enter' || e.key.toLowerCase() === 'c' || e.key.toLowerCase() === 's') {
          e.preventDefault();
          handleCorrectAnswer(bookedTeam);
          return;
        }
        if (e.key.toLowerCase() === 'e' || e.key.toLowerCase() === 'x' || e.key === 'Escape' || e.key === 'Backspace') {
          e.preventDefault();
          handleWrongAnswer(bookedTeam);
          return;
        }
      }

      // Tasti 1, 2, 3: prenotazione manuale squadra (se non esclusa, non già assegnata né prenotata e soluzione non ancora svelata)
      if (['1', '2', '3'].includes(e.key) && step < MAX_STEP && !isAutoAdvancing && assignedTeam === null && bookedTeam === null) {
        const teamNum = parseInt(e.key, 10);
        if (!(excludedTeams || []).includes(teamNum)) {
          e.preventDefault();
          handleManualBook(teamNum);
          return;
        }
      }

      if (e.key === 'ArrowRight') {
        if (bookedTeam !== null && assignedTeam === null && step + 1 >= MAX_STEP) {
          e.preventDefault();
          handleCorrectAnswer(bookedTeam, false);
          setStep(MAX_STEP);
          return;
        }
        setStep(prev => Math.min(prev + 1, MAX_STEP));
      } else if (e.key === 'ArrowLeft') {
        setStep((prev) => {
          const next = Math.max(prev - 1, 0);
          if (next === 0) {
            setLockedStep(null);
            setAssignedTeam(null);
          }
          return next;
        });
      } else if (e.key.toLowerCase() === 's' || e.key === 'Enter') {
        if (step < MAX_STEP) {
          setIsAutoAdvancing(true);
          if (lockedStep === null && (bookedTeam !== null || assignedTeam !== null)) {
            setLockedStep(step);
          }
        }
      } else if (e.key.toLowerCase() === 'e' || e.key.toLowerCase() === 'x') {
        if (canPlayAudio) box2SuspenseSoundFX.resume();
        setShowError(true);
      } else if (e.key.toLowerCase() === 'm') {
        if (!canPlayAudio) return;
        if (audioRef.current) {
          if (audioRef.current.paused) {
            audioRef.current.play().catch(err => console.error("Audio play error:", err));
          } else {
            audioRef.current.pause();
          }
        } else {
          const audioPath = gameData.audio || (gameData as any).confermaAudio;
          if (audioPath) {
            const resolvedUrl = assetUrl(audioPath);
            if (resolvedUrl) {
              const newAudio = new Audio(resolvedUrl);
              audioRef.current = newAudio;
              newAudio.play().catch(err => console.error("Audio play error:", err));
            }
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAutoAdvancing, step, interactive, canPlayAudio, lockedStep, setLockedStep, setAssignedTeam, setBookedTeam, setShowError, bookedTeam, assignedTeam, excludedTeams, displayedPoints, gameData.audio, (gameData as any).confermaAudio]);

  // Calcola se un tassello deve essere visibile o coperto
  const isTileRevealed = (tileIndex: number) => {
    if (revealAll || step >= 9) return true; // Soluzione svelata
    const orderIndex = tileOrder.indexOf(tileIndex);
    const revealStep = Math.floor(orderIndex / tilesPerStep) + 1; // da 1 a 4
    return step >= (revealStep * 2);
  };

  const currentSfondo = gameData.sfondo || '/Icone/sfondi/sfondo_box1_foresta_musicale.jpg';

  return (
    <div
      className={`relative w-full h-full ${currentSfondo ? 'bg-black' : 'bg-gradient-to-br from-neutral-950 to-neutral-900'} overflow-hidden transition-transform duration-100 ${showError ? 'animate-shake' : ''}`}
      style={currentSfondo ? { backgroundImage: assetUrlCss(currentSfondo), backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' } : {}}
    >
      <style>{`
        @keyframes curtainIntroReveal {
          0% {
            opacity: 1;
            transform: scale(1.04);
          }
          65% {
            opacity: 1;
            transform: scale(1);
          }
          100% {
            opacity: 0;
            transform: scale(1);
            visibility: hidden;
          }
        }
      `}</style>

      {/* Overlay di transizione d'ingresso fluida dalla Spiegazione (nessun taglio secco) */}
      {showIntroTransition && (
        <div
          className="absolute inset-0 z-[120] pointer-events-none flex flex-col items-center justify-center overflow-hidden"
          style={{ animation: 'curtainIntroReveal 1.8s cubic-bezier(0.16, 1, 0.3, 1) forwards' }}
        >
          {/* Velo scuro che si apre dolcemente */}
          <div className="absolute inset-0 bg-[#060913]/90 backdrop-blur-md" />
          
          {/* Fascio laser orizzontale olografico */}
          <div className="w-full h-[2px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_35px_#38bdf8] animate-pulse" />
          
          {/* Titolo broadcast TV di apertura prima domanda */}
          <div className="relative z-10 flex flex-col items-center gap-3 p-8 rounded-3xl bg-slate-950/85 border border-cyan-400/40 shadow-[0_0_60px_rgba(6,182,212,0.4)] animate-zoom-in">
            <div className="flex items-center gap-2 px-3.5 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-[11px] font-mono font-bold tracking-widest text-cyan-300 uppercase">
              IMPERIO VIII • GIOCO 1
            </div>
            <h2 className="text-5xl lg:text-6xl font-black uppercase tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 font-serif drop-shadow-[0_4px_25px_rgba(245,158,11,0.6)]">
              PRIMA DOMANDA
            </h2>
            <span className="text-sm font-mono font-bold tracking-[0.25em] text-slate-300 uppercase">
              {gameData?.titoloGioco || gameData?.titolo || 'IL MIO NOME È NESSUNO'}
            </span>
          </div>
        </div>
      )}
      {/* Overlay Errore */}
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
      {!gameData.sfondo && (
        <>
          <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-blue-500/10 blur-[120px] rounded-full pointer-events-none" />
          <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-purple-500/10 blur-[120px] rounded-full pointer-events-none" />
        </>
      )}

      {/* Layout a tutto schermo 1920×1080 */}
      <div className="relative w-full h-full">

        {/* AREA IMMAGINE */}
        <div className="absolute left-[4%] top-[5%] w-[38%] h-[68%] border-[18px] border-[#8e3600] bg-black overflow-hidden shadow-2xl">
          <img
            src={assetUrl(gameData.immagineSegreta)}
            alt="Immagine Segreta"
            className="w-full h-full object-cover"
          />
          <div
            className="absolute inset-0 grid"
            style={{
              gridTemplateColumns: `repeat(${gameData.griglia.colonne}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${gameData.griglia.righe}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: totalTiles }).map((_, i) => (
              <div
                key={i}
                className={`w-full h-full bg-[#181a1d] border border-white/5 transition-all duration-700 ease-in-out ${
                  isTileRevealed(i) ? 'opacity-0 scale-95' : 'opacity-100'
                }`}
              />
            ))}
          </div>
        </div>

        {/* AREA INDIZI */}
        <div className="absolute left-[45%] top-[5%] w-[51%] h-[68%] flex flex-col justify-between">
          {gameData.indizi.map((indizio: any, idx: number) => (
            <div
              key={idx}
              className={`relative flex items-stretch h-[23%] transition-all duration-700 ${
                step >= (idx * 2 + 1) || revealAll ? 'opacity-100 translate-x-0' : 'opacity-0 pointer-events-none'
              }`}
            >
              <div className="w-[102px] h-[102px] bg-[#fe7507] border-[9px] border-[#0f2d54] rounded-full flex items-center justify-center z-10 shadow-lg flex-shrink-0" />
              <div className="ml-6 pl-10 pr-8 flex-1 bg-[#fe7507] border-[9px] border-[#0f2d54] rounded-[50px] flex items-center shadow-md h-[102px]">
                <AutoFitText
                  text={indizio.testo}
                  maxFontSize={38}
                  minFontSize={13}
                  fallbackWidth={760}
                  fallbackHeight={84}
                  align="left"
                  className="text-white font-black drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)] tracking-tight"
                />
              </div>
            </div>
          ))}
        </div>

        {/* CATEGORIA / SOLUZIONE (Sotto l'immagine) */}
        <div className="absolute left-[4%] top-[77%] w-[38%] h-[16%]">
          <div className={`w-full h-full bg-[#792ba6] border-[9px] border-[#0f2d54] rounded-[30px] flex items-center justify-center shadow-xl transition-all duration-700 ${step === MAX_STEP || revealAll ? 'scale-105 shadow-[0_0_50px_rgba(121,43,166,0.6)]' : ''}`}>
            <div className="text-center px-6 w-full">
              {revealAll ? (
                <div className="flex flex-col items-center justify-center">
                  <span className="text-[11px] font-bold text-yellow-400 uppercase tracking-widest block mb-0.5">
                    {gameData.soluzione.categoria}
                  </span>
                  <h2 className="text-white font-black text-[32px] uppercase tracking-tight leading-none truncate">
                    {gameData.soluzione.titolo}
                  </h2>
                </div>
              ) : step < MAX_STEP ? (
                <h2 className="text-white font-black text-[32px] uppercase tracking-tighter truncate">
                  {gameData.soluzione.categoria}
                </h2>
              ) : (
                <div className="animate-zoom-in">
                  <h2 className="text-white font-black text-[36px] uppercase tracking-tight leading-none truncate">
                    {gameData.soluzione.titolo}
                  </h2>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Box dei Punteggi (Sotto gli indizi) */}
        {(step < MAX_STEP || (lockedStep !== null && assignedTeam !== null)) && (
          <div className="absolute left-[45%] top-[75%] w-[51%] h-[18%] flex flex-col items-center justify-center gap-2">
            <div className={`px-6 py-2 rounded-2xl backdrop-blur-md flex flex-col items-center min-w-[280px] transition-all duration-500 border ${
              lockedStep !== null 
                ? 'bg-amber-950/80 border-amber-400 shadow-[0_0_40px_rgba(251,191,36,0.6)] animate-pulse'
                : 'bg-black/85 border-white/20 shadow-[0_10px_30px_rgba(0,0,0,0.8)]'
            }`}>
              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-white/50 mb-0.5">
                {lockedStep !== null ? 'Punteggio Bloccato' : 'Valore Risposta'}
              </span>
              <span className={`text-2xl font-black tabular-nums transition-colors duration-500 ${
                lockedStep !== null ? 'text-amber-300 drop-shadow-[0_0_15px_rgba(251,191,36,0.9)]' : 'text-amber-400 drop-shadow-[0_0_12px_rgba(251,191,36,0.4)]'
              }`}>
                {displayedPoints.toLocaleString('it-IT')} pt
              </span>
            </div>

            {/* Banner visivo squadra prenotata al buzzer (visibile solo per il Relatore) */}
            {isPresenterMode && bookedTeam !== null && assignedTeam === null && (
              <div className={`my-1 px-5 py-2.5 rounded-2xl border-2 shadow-2xl flex flex-wrap items-center justify-center gap-3 animate-pulse ${
                bookedTeam === 1
                  ? 'bg-red-950/95 border-red-500 text-red-200 shadow-[0_0_25px_rgba(239,68,68,0.7)]'
                  : bookedTeam === 2
                  ? 'bg-blue-950/95 border-blue-500 text-blue-200 shadow-[0_0_25px_rgba(59,130,246,0.7)]'
                  : 'bg-emerald-950/95 border-emerald-500 text-emerald-200 shadow-[0_0_25px_rgba(16,185,129,0.7)]'
              }`}>
                <span className="text-xl">⚡</span>
                <span className="font-black text-sm md:text-base uppercase tracking-wider">
                  {teamNames[bookedTeam - 1] || `SQUADRA ${bookedTeam}`} SI È PRENOTATA!
                </span>
                {interactive && (
                  <div className="flex items-center gap-2 ml-2">
                    <span className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider rounded-lg bg-black/40 text-white/85 border border-white/15">
                      Premi S / Invio per Soluzione (+{displayedPoints.toLocaleString('it-IT')} pt)
                    </span>
                    <button
                      type="button"
                      onClick={() => handleWrongAnswer(bookedTeam)}
                      className="px-3 py-1.5 text-xs font-black uppercase rounded-lg bg-red-600 hover:bg-red-500 text-white shadow-lg transition-all cursor-pointer flex items-center gap-1.5 hover:scale-105 active:scale-95 border border-red-400"
                      title="Risposta errata: esclude la squadra per il resto della manche e resetta la pulsantiera (Esc / E / X)"
                    >
                      <span>✕</span> Errata / Escludi
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Banner visivo squadre escluse da questa manche (solo Relatore) */}
            {isPresenterMode && excludedTeams && excludedTeams.length > 0 && assignedTeam === null && (
              <div className="flex items-center gap-2 text-xs font-bold text-red-300 bg-red-950/70 border border-red-500/30 px-3.5 py-1 rounded-full shadow-md">
                <span>🚫 Escluse dalla manche:</span>
                {excludedTeams.map((tNum) => (
                  <span key={tNum} className="flex items-center gap-1.5 bg-black/50 px-2 py-0.5 rounded text-white/70">
                    <span className="line-through">{teamNames[tNum - 1] || `Squadra ${tNum}`}</span>
                    {interactive && (
                      <button
                        type="button"
                        onClick={() => {
                          setExcludedTeams(prev => (prev || []).filter(n => n !== tNum));
                          sendSerialReset();
                        }}
                        className="text-[10px] text-amber-400 hover:text-amber-200 underline cursor-pointer font-normal"
                        title="Riammetti questa squadra alla manche"
                      >
                        (riammetti)
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}

            {/* Conferma Punteggio Assegnato (solo Relatore) */}
            {isPresenterMode && interactive && assignedTeam !== null && (
              <div className="mt-0.5 flex flex-col items-center gap-1.5">
                <div className="flex items-center gap-3 bg-white/10 border border-white/10 px-4 py-1 rounded-full text-xs font-bold">
                  <span className="text-emerald-400">✓ Assegnati a {teamNames[assignedTeam - 1] || `Squadra ${assignedTeam}`}</span>
                  <button 
                    onClick={handleResetPoints}
                    className="text-white/40 hover:text-red-400 transition-colors uppercase tracking-wider text-[10px] cursor-pointer"
                  >
                    Annulla
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default GameBoard;
