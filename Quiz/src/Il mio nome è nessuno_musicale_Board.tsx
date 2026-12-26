import React, { useState, useEffect, useRef } from 'react';
import { useGameData } from './context/GameDataContext';
import { assetUrl, assetUrlCss } from './lib/assetUrl';
import { useSyncedState } from './hooks/useSyncedState';
import { useScores } from './context/ScoreContext';
import { sendSerialReset } from './lib/webSerial';
import AutoFitText from './components/AutoFitText';
import { playTeamBookingSound } from './lib/teamBookingSound';
import { box2SuspenseSoundFX } from './lib/box2SuspenseSoundFX';

// ============================================================================
// Layout esportato da Figma e reso Responsivo con Navigazione a Frecce e Audio
// ============================================================================

interface SvgIconProps {
  fileName?: string;
  className?: string;
  altText: string;
  isVisible: boolean;
}

// Icona standard per gli strumenti musicali (con animazione e hover)
const SvgIcon: React.FC<SvgIconProps> = ({ fileName, className, altText, isVisible }) => (
  <div 
    className={`absolute z-20 transition-opacity duration-300 ${isVisible ? 'animate-bounce-in opacity-100' : 'opacity-0 scale-75 pointer-events-none'} ${className}`}
  >
    <div
      className="w-full h-full rounded-full border-2 border-white/20 flex items-center justify-center p-[10%] bg-white/5 shadow-[0_0_15px_rgba(255,255,255,0.1)] backdrop-blur-md transition-all duration-300 hover:scale-110 hover:shadow-[0_0_30px_rgba(255,255,255,0.4)] hover:border-white/60 cursor-pointer"
      title={altText}
    >
      {fileName ? (
        <img src={assetUrl(`Icone/${fileName}`)} alt={altText} className="w-full h-full object-contain filter drop-shadow-lg" />
      ) : (
        <span className="text-white font-bold text-[clamp(0.6rem,1.2vw,1.2rem)] text-center leading-tight drop-shadow-md">{altText}</span>
      )}
    </div>
  </div>
);

// Componente dinamico per l'Indizio: Ricostruisce pixel-perfect la grafica di Figma
// Utilizza percentuali interne per garantire che le proporzioni rimangano intatte a qualsiasi risoluzione.
const DynamicHint: React.FC<{
  note: { id: number; text: string; color: string };
  fileName: string;
  altText: string;
  isDotVisible: boolean;
  isStructureVisible: boolean;
  className: string;
  stemSide: 'left' | 'right';
  compH: number;
  innerRef?: React.RefObject<HTMLDivElement | null>;
  yOffset?: number;
}> = ({ note, fileName, altText, isDotVisible, isStructureVisible, className, stemSide, compH, innerRef, yOffset = 0 }) => {
  const isActive = isDotVisible || isStructureVisible;
  const isUp = fileName.includes("Nota1.svg") || fileName.includes("Nota3.svg");

  // Proporzioni fisse basate sulla "Union" di Figma
  const compW = isUp ? 640.36 : 589;

  // Dimensioni Elementi (px)
  const boxW = isUp ? 551.93 : 589;
  const boxH = isUp ? 102.21 : 102;
  const stemW = isUp ? 37.82 : 38;
  const noteW = 128.25; 
  const noteH = 105.3;

  // Posizionamento orizzontale (px riferiti alla Union)
  const boxL = isUp ? 88.43 : 0;
  const stemL = isUp ? 88.43 : (589 - 38);
  const noteL = isUp ? 0 : (589 - 125);

  return (
    <div className={`absolute pointer-events-none transition-all duration-700 ${isActive ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-95 translate-y-4'} ${className}`}
         style={{ 
           width: `${(compW / 1920) * 100}%`, 
           aspectRatio: `${compW}/${compH}`,
         }}>

      <div className="relative w-full h-full">
        {/* 0. PALLINO INDIZIO (solo sul pentagramma, prima della nota completa) */}
        <div
          className={`absolute z-30 rounded-full border-[clamp(2px,0.25vw,5px)] border-[#002164] bg-[#3373CA] shadow-[0_0_12px_rgba(51,115,202,0.6)] transition-all duration-500 ${isDotVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-75'}`}
          style={{
            width: `${(noteW * 0.55 / compW) * 100}%`,
            height: `${(noteH * 0.55 / compH) * 100}%`,
            bottom: `${(noteH * 0.225 / compH) * 100}%`,
            left: `${((noteL + noteW * 0.225) / compW) * 100}%`,
          }}
        />

        {/* 1. IL BOX (Rectangle 1) */}
        <div 
          ref={innerRef}
          className={`absolute z-20 pointer-events-auto flex items-center justify-center px-[5%] py-[3%] transition-all duration-500 ${isStructureVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'}`}
          style={{
            backgroundColor: note.color,
            bottom: `${100 - (boxH / compH * 100)}%`, 
            left: `${(boxL / compW) * 100}%`,
            width: `${(boxW / compW) * 100}%`,
            height: `${(boxH / compH) * 100}%`,
            minHeight: `${(boxH / compH) * 100}%`,
            borderRadius: stemSide === 'left' ? '1.5rem 1.5rem 1.5rem 0' : '1.5rem 1.5rem 0 1.5rem',
            transform: `translateY(-${yOffset}px)`
          }}
        >
          <AutoFitText
            text={note?.text}
            maxFontSize={38}
            minFontSize={13}
            fallbackWidth={isUp ? 496 : 530}
            fallbackHeight={96}
            align="center"
            className="text-white font-black drop-shadow-[0_2px_5px_rgba(0,0,0,0.9)] tracking-tight"
          />
          <div className="absolute top-[10%] left-[5%] w-[25%] h-[10%] rounded-full bg-white/30 pointer-events-none"></div>
        </div>

        {/* 2. L'ASTA (Rectangle 2) */}
        <div 
          className={`absolute z-10 transition-all duration-500 ${isStructureVisible ? 'opacity-100' : 'opacity-0'}`}
          style={{
            backgroundColor: note.color,
            bottom: `${(noteH / compH * 100 / 2)}%`,
            left: `${(stemL / compW) * 100}%`,
            width: `${(stemW / compW) * 100}%`,
            // Altezza dinamica: base + offset di spostamento
            height: `calc(${100 - (boxH / compH * 100) - (noteH / compH * 100 / 2) + 1}% + ${yOffset}px)`,
          }}
        />

        {/* 3. LA NOTA (Ellipse 6) — appare insieme a gambo e box */}
        <div 
          className={`absolute z-30 drop-shadow-xl flex items-center justify-center transition-all duration-500 ${isStructureVisible ? 'opacity-100 scale-100' : 'opacity-0 scale-75'}`}
          style={{
            width: `${(noteW / compW) * 100}%`, 
            height: `${(noteH / compH) * 100}%`,
            bottom: 0,
            left: `${(noteL / compW) * 100}%`,
            transform: 'rotate(-30.66deg)',
            backgroundColor: note.color,
            borderRadius: '50%',
          }}
        >
          <img 
            src={assetUrl(`Icone/${fileName}`)} 
            alt={altText} 
            className={`${fileName.includes('Nota3.svg') ? 'w-[75%] h-[75%]' : 'w-[95%] h-[95%]'} object-contain transform rotate-[30.66deg]`} 
          />
        </div>

      </div>

    </div>
  );
};

// Componente per la Soluzione Finale
const Solution: React.FC<{ isVisible: boolean; revealAll?: boolean }> = ({ isVisible, revealAll = false }) => {
  const gameData = useGameData();
  if (!gameData) return <div className="text-white flex items-center justify-center w-full h-full">In attesa di dati...</div>;

  const rawArtista = (gameData.soluzione?.artista || '').trim().replace(/^[-–—\s]+/, '').replace(/[-–—\s]+$/, '');
  const rawAnno = (gameData.soluzione?.anno || '').trim().replace(/^[-–—\s]+/, '').replace(/[-–—\s]+$/, '');
  const subtitle = (rawArtista && rawAnno)
    ? (rawArtista.toLowerCase() === rawAnno.toLowerCase() ? rawArtista : `${rawArtista} - ${rawAnno}`)
    : (rawArtista || rawAnno);

  if (revealAll && isVisible) {
    return (
      <div className="absolute bottom-4 left-4 z-50 px-6 py-4 rounded-2xl border border-yellow-500/30 bg-slate-900/90 backdrop-blur-lg shadow-[0_10px_30px_rgba(0,0,0,0.5)] border-l-4 border-l-yellow-500 max-w-md pointer-events-auto animate-zoom-in">
        <span className="text-[9px] font-black text-yellow-500 uppercase tracking-widest block mb-1">Soluzione Finale</span>
        <h2 className="text-xl font-black text-white leading-tight">
          {gameData.soluzione.titolo}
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
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center animate-fade-in">
    <div className="relative group flex flex-col items-center">
      {/* Bagliore retrostante */}
      <div className="absolute -inset-10 bg-gradient-to-r from-blue-600 to-purple-600 rounded-full blur-3xl opacity-20 group-hover:opacity-40 transition duration-1000"></div>
      
      <div className="relative text-center space-y-4 px-10 py-12 rounded-3xl border border-white/10 bg-black/40 backdrop-blur-2xl shadow-2xl overflow-hidden">
        {/* Effetto luce che scorre */}
        <div className="absolute top-0 -left-[100%] w-[200%] h-full bg-gradient-to-r from-transparent via-white/5 to-transparent skew-x-12 group-hover:left-[100%] transition-all duration-1000 ease-in-out"></div>

        <h2 className="text-[clamp(2rem,6vw,5rem)] font-black text-white tracking-tighter leading-none animate-zoom-in">
          {gameData.soluzione.titolo}
        </h2>
        <div className="h-1 w-24 bg-gradient-to-r from-blue-500 to-purple-500 mx-auto rounded-full animate-fade-in" style={{ '--animation-delay': '0.4s' } as React.CSSProperties}></div>
        {subtitle && (
          <p className="text-[clamp(1rem,2vw,1.8rem)] font-light text-white/70 tracking-[0.3em] uppercase animate-fade-up" style={{ '--animation-delay': '0.6s' } as React.CSSProperties}>
            {subtitle}
          </p>
        )}
      </div>
    </div>
  </div>
  );
};

const GameBoard: React.FC<{ interactive?: boolean; revealAll?: boolean; isPresenter?: boolean }> = ({ interactive = true, revealAll = false, isPresenter = false }) => {
  const gameData = useGameData();
  const slideId = gameData.slideId ?? 'sandbox';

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

  // Stato per tenere traccia dello step attuale (da 0 a 10)
  // 0 = vuoto, 1-9 = Strumenti e Indizi, 10 = Soluzione
  const [step, setStep] = useSyncedState(`playstate_${slideId}_step`, 0);
  const [prevStep, setPrevStep] = useState(0);
  const [isAutoAdvancing, setIsAutoAdvancing] = useSyncedState(`playstate_${slideId}_auto`, false);
  const [showError, setShowError] = useSyncedState<boolean>(`playstate_${slideId}_show_error`, false);
  const prevShowErrorRef = useRef<boolean>(showError);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastKeyTimeRef = useRef<number>(0);
  const lastPlayedStepRef = useRef<number>(step);

  const [assignedTeam, setAssignedTeam] = useSyncedState<number | null>(`playstate_${slideId}_assigned_team`, null);
  const [bookedTeam, setBookedTeam] = useSyncedState<number | null>(`playstate_${slideId}_booked_team`, null);
  const [lockedStep, setLockedStep] = useSyncedState<number | null>(`playstate_${slideId}_locked_step`, null);
  const [excludedTeams, setExcludedTeams] = useSyncedState<number[]>(`playstate_${slideId}_excluded_teams`, []);
  const bookedTeamRef = useRef<number | null>(bookedTeam);
  bookedTeamRef.current = bookedTeam;

  const stopCurrentAudio = React.useCallback(() => {
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {}
    }
  }, []);

  // L'audio deve suonare SOLO dalla finestra del relatore o in sandbox, mai dalla finestra pubblico/squadre
  const isPresenterMode = React.useMemo(() => {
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
    if (currentStep >= 10) return 0;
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
    if (autoAdvance && step < 10) {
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
    if (step >= 10 || isAutoAdvancing) return;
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

  // Quando una squadra si prenota (via buzzer fisico o tastiera) prima della soluzione, ferma subito l'audio in riproduzione
  useEffect(() => {
    if (bookedTeam !== null && step < 10 && !isAutoAdvancing) {
      stopCurrentAudio();
    }
  }, [bookedTeam, step, isAutoAdvancing, stopCurrentAudio]);

  // Salvaguardia anti-race: a soluzione già svelata (o in svelamento automatico) senza squadra assegnata,
  // annulla eventuali prenotazioni tardive così non si ferma la canzone soluzione né compare "0 pt"
  useEffect(() => {
    if (isPresenterMode && interactive && (step >= 10 || isAutoAdvancing) && bookedTeam !== null && assignedTeam === null) {
      setBookedTeam(null);
      if (lockedStep !== null && lockedStep >= 10) {
        setLockedStep(null);
      }
    }
  }, [isPresenterMode, interactive, step, isAutoAdvancing, bookedTeam, assignedTeam, lockedStep, setBookedTeam, setLockedStep]);

  // Cleanup dell'audio all'unmount del componente
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
    };
  }, []);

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

  // Refs per monitorare l'altezza dei box 1 e 3
  const box1Ref = useRef<HTMLDivElement>(null);
  const box3Ref = useRef<HTMLDivElement>(null);
  const [offsetLeft, setOffsetLeft] = useState(0);
  const [offsetRight, setOffsetRight] = useState(0);

  // Aggiorna gli offset quando cambiano gli indizi o lo step
  useEffect(() => {
    const updateOffsets = () => {
      if (box1Ref.current) {
        // Calcola l'altezza extra rispetto all'altezza base (circa 22% di compH)
        const baseH = (102.21 / 465.73) * box1Ref.current.parentElement!.offsetHeight;
        const extra = Math.max(0, box1Ref.current.offsetHeight - baseH);
        setOffsetLeft(extra);
      }
      if (box3Ref.current) {
        const baseH = (102.21 / 465.73) * box3Ref.current.parentElement!.offsetHeight;
        const extra = Math.max(0, box3Ref.current.offsetHeight - baseH);
        setOffsetRight(extra);
      }
    };

    updateOffsets();
    // Aggiungiamo un piccolo delay per assicurarci che il layout sia stabilizzato
    const timer = setTimeout(updateOffsets, 100);
    window.addEventListener('resize', updateOffsets);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', updateOffsets);
    };
  }, [step, gameData.indizi]);


  // Mappa delle canzoni per i passi in cui compaiono gli strumenti
  const audioMap: Record<number, string> = React.useMemo(() => {
    return gameData.strumenti.reduce((acc: any, obj: any) => {
      if (obj.audio) {
        acc[obj.step] = obj.audio;
      }
      return acc;
    }, {} as Record<number, string>);
  }, [gameData.strumenti]);

  // Gestione dell'avanzamento automatico verso la soluzione
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (isAutoAdvancing) {
      if (step < 10) {
        // Determiniamo il delay in base allo step SUCCESSIVO che sta per apparire
        const nextStep = step + 1;
        let delay = 1000; // Default per gli indizi
        
        if (nextStep % 2 !== 0) {
          delay = 700;  // Strumenti (veloci)
        } else if (nextStep === 10) {
          delay = 1500; // Soluzione finale (un po' più di enfasi)
        }

        timer = setTimeout(() => {
          setPrevStep(step);
          setStep(prev => prev + 1);
        }, delay);
      } else {
        setIsAutoAdvancing(false);
      }
    }
    return () => clearTimeout(timer);
  }, [step, isAutoAdvancing]);

  // Gestione dell'audio al cambio di step: ferma IMMEDIATAMENTE l'audio precedente
  useEffect(() => {
    // Controlliamo se lo step è effettivamente cambiato
    const stepChanged = step !== lastPlayedStepRef.current;
    lastPlayedStepRef.current = step;

    // Fermiamo SEMPRE qualsiasi audio in riproduzione quando lo step cambia
    if (stepChanged && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }

    // Determiniamo il path dell'audio per il NUOVO step
    let audioPath = '';
    if (step === 10 && gameData.soluzione?.audio) {
      audioPath = gameData.soluzione.audio;
    } else if (audioMap[step]) {
      audioPath = audioMap[step];
    }

    const isBackingFromSolution = prevStep === 10 && step === 9;
    const isSolutionStep = step === 10;
    const shouldPlay = stepChanged && (!isAutoAdvancing || isSolutionStep) && !isBackingFromSolution && canPlayAudio && (bookedTeamRef.current === null || isSolutionStep);

    if (shouldPlay && audioPath) {
      const newAudio = new Audio(assetUrl(audioPath));
      audioRef.current = newAudio;
      newAudio.play().catch(error => console.log('Autoplay intercettato dal browser:', error));
    }
  }, [step, isAutoAdvancing, prevStep, canPlayAudio, gameData.soluzione, audioMap]);

  useEffect(() => {
    console.log(`[MusicBoard Step Effect] Step changed to: ${step}, canPlayAudio: ${canPlayAudio}`);
    if (!canPlayAudio && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
  }, [step, canPlayAudio]);

  // Ascolta la pressione dei tasti freccia e comandi speciali
  useEffect(() => {
    if (!interactive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Se stiamo avanzando automaticamente, ignoriamo gli input per evitare conflitti
      if (isAutoAdvancing) return;

      const now = Date.now();
      if (now - lastKeyTimeRef.current < 200) {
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
      if (['1', '2', '3'].includes(e.key) && step < 10 && !isAutoAdvancing && assignedTeam === null && bookedTeam === null) {
        const teamNum = parseInt(e.key, 10);
        if (!(excludedTeams || []).includes(teamNum)) {
          e.preventDefault();
          handleManualBook(teamNum);
          return;
        }
      }

      // Tasto M: Avvia / Pausa l'audio dello strumento corrente (solo finestra Relatore / Sandbox)
      if (e.key.toLowerCase() === 'm') {
        if (!canPlayAudio) return;
        if (audioRef.current) {
          if (audioRef.current.paused) {
            audioRef.current.play().catch(err => console.log('Errore play audio:', err));
          } else {
            audioRef.current.pause();
          }
        } else {
          // Se l'audio si era fermato o non era partito, possiamo riavviarlo
          const currentAudioPath = (step === 10 && gameData.soluzione?.audio) ? gameData.soluzione.audio : audioMap[step];
          if (currentAudioPath) {
            const newAudio = new Audio(assetUrl(currentAudioPath));
            audioRef.current = newAudio;
            newAudio.play().catch(err => console.log('Errore play audio:', err));
          }
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        if (bookedTeam !== null && assignedTeam === null && step + 1 >= 10) {
          e.preventDefault();
          handleCorrectAnswer(bookedTeam, false);
          setPrevStep(step);
          setStep(10);
          return;
        }
        setStep((prev) => {
          if (prev < 10) {
            setPrevStep(prev);
            return prev + 1;
          }
          return prev;
        });
      } else if (e.key === 'ArrowLeft') {
        setStep((prev) => {
          if (prev > 0) {
            setPrevStep(prev);
            const next = prev - 1;
            if (next === 0) {
              setLockedStep(null);
              setAssignedTeam(null);
            }
            return next;
          }
          return prev;
        });
      } else if (e.key === 'Enter' || e.key.toLowerCase() === 's') {
        // Avvia la sequenza di rivelazione rapida fino alla fine
        if (step < 10) {
          setIsAutoAdvancing(true);
          if (lockedStep === null && (bookedTeam !== null || assignedTeam !== null)) {
            setLockedStep(step);
          }
        }
      } else if (e.key.toLowerCase() === 'e' || e.key.toLowerCase() === 'x') {
        // Attiva l'effetto di errore
        if (canPlayAudio) box2SuspenseSoundFX.resume();
        setShowError(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [interactive, canPlayAudio, step, isAutoAdvancing, lockedStep, setLockedStep, setAssignedTeam, setBookedTeam, setShowError, bookedTeam, assignedTeam, excludedTeams, displayedPoints]);

  const currentSfondo = gameData.sfondo || '/Icone/sfondi/sfondo_box1_foresta_musicale.jpg';

  return (
    <div 
      className={`relative w-full min-h-screen ${currentSfondo ? 'bg-black' : 'bg-gradient-to-br from-neutral-950 to-neutral-900'} overflow-hidden flex items-center justify-center transition-transform duration-100 ${showError ? 'animate-shake' : ''}`}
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
      
      {/* Overlay di Errore (Flash Rosso + X Centrale) */}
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
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-blue-500/10 blur-[120px] rounded-full pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[50%] h-[50%] bg-purple-500/10 blur-[120px] rounded-full pointer-events-none" />

      {/* 
        CONTENITORE RESPONSIVO (Ratio 1920:668)
        Ripristiniamo le proporzioni originali per le SVGs complete.
      */}
      <div className="relative w-full max-w-[1920px] aspect-[1920/668]">
        
        {/* PENTAGRAMMA (Sempre visibile) */}
        <div className={`absolute left-0 w-full z-0 pointer-events-none flex justify-center transition-opacity duration-1000 ${step === 10 || revealAll ? 'opacity-0' : 'opacity-40'}`} style={{ top: '28.44%', height: '63.17%' }}>
          <img src={assetUrl('Icone/nessuno_musicale/Pentagramma.svg')} alt="Pentagramma" className="w-full h-full object-contain drop-shadow-[0_0_8px_rgba(255,255,255,0.8)]" />
        </div>

        {/* STRUMENTI (Gestiti dallo stato 'step' e da gameData) */}
        {gameData.strumenti.map((strum: any) => (
          <SvgIcon 
            key={strum.step}
            fileName={strum.icona} 
            altText={strum.nome} 
            className={`w-[7.5%] h-[21.5%] ${strum.posizione} transition-all duration-1000 ${step === 10 || revealAll ? 'opacity-0 scale-50' : ''}`} 
            isVisible={(step >= strum.step && step < 10) || revealAll} 
          />
        ))}

        {/* NOTE INDIZI (Dinamicamente generate in base all'SVG di Figma) */}
        
        {/* Primo Indizio (Verde) - Nota sulla 2ª riga dal basso, Box sopra la 1ª riga */}
        <DynamicHint 
          note={gameData.indizi[0]}
          fileName="nessuno_musicale/Nota1.svg" 
          altText="Primo Indizio"
          isDotVisible={false}
          isStructureVisible={revealAll || (step >= 2 && step < 10)}
          className="top-[12.5%] left-[7.13%]"
          stemSide="left"
          compH={465.73}
          innerRef={box1Ref}
        />

        {/* Secondo Indizio (Rosso) - Nota sulla 3ª riga dal basso, Box sopra il verde */}
        <DynamicHint 
          note={gameData.indizi[1]}
          fileName="nessuno_musicale/Nota2.svg" 
          altText="Secondo Indizio"
          isDotVisible={false}
          isStructureVisible={revealAll || (step >= 4 && step < 10)}
          className="top-[-3.77%] left-[11.77%]"
          stemSide="right"
          compH={472.12}
          yOffset={offsetLeft}
        />

        {/* Terzo Indizio (Blu) - Nota sulla 2ª riga dal basso, Box sopra la 1ª riga */}
        <DynamicHint 
          note={gameData.indizi[2]}
          fileName="nessuno_musicale/Nota3.svg" 
          altText="Terzo Indizio"
          isDotVisible={false}
          isStructureVisible={revealAll || (step >= 6 && step < 10)}
          className="top-[12.5%] left-[56.66%]"
          stemSide="left"
          compH={465.73}
          innerRef={box3Ref}
        />

        {/* Quarto Indizio (Arancione) - Nota sulla 3ª riga dal basso, Box sopra il blu */}
        <DynamicHint 
          note={gameData.indizi[3]}
          fileName="nessuno_musicale/Nota4.svg" 
          altText="Quarto Indizio"
          isDotVisible={false}
          isStructureVisible={revealAll || (step >= 8 && step < 10)}
          className="top-[-3.77%] left-[61.35%]"
          stemSide="right"
          compH={472.12}
          yOffset={offsetRight}
        />

        {/* Soluzione Finale */}
        <Solution isVisible={revealAll || step === 10} revealAll={revealAll} />

        {/* Box dei Punteggi Centrale Sotto il Pentagramma */}
        {(step < 10 || (lockedStep !== null && assignedTeam !== null)) && (
          <div className="absolute bottom-[-24%] left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-3">
            <div className={`px-8 py-3 rounded-2xl backdrop-blur-md flex flex-col items-center min-w-[280px] transition-all duration-500 border ${
              lockedStep !== null 
                ? 'bg-amber-950/80 border-amber-400 shadow-[0_0_40px_rgba(251,191,36,0.6)] animate-pulse'
                : 'bg-black/85 border-white/20 shadow-[0_10px_30px_rgba(0,0,0,0.8)]'
            }`}>
              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-white/50 mb-1">
                {lockedStep !== null ? 'Punteggio Bloccato' : 'Valore Risposta'}
              </span>
              <span className={`text-3xl font-black tabular-nums transition-colors duration-500 ${
                lockedStep !== null ? 'text-amber-300 drop-shadow-[0_0_15px_rgba(251,191,36,0.9)]' : 'text-amber-400 drop-shadow-[0_0_12px_rgba(251,191,36,0.4)]'
              }`}>
                {displayedPoints.toLocaleString('it-IT')} pt
              </span>
            </div>

            {/* Banner visivo squadra prenotata al buzzer (visibile solo per il Relatore) */}
            {isPresenterMode && bookedTeam !== null && assignedTeam === null && (
              <div className={`my-1.5 px-5 py-2.5 rounded-2xl border-2 shadow-2xl flex flex-wrap items-center justify-center gap-3 animate-pulse ${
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
              <div className="mt-1 flex flex-col items-center gap-1.5">
                <div className="flex items-center gap-3 bg-white/10 border border-white/10 px-4 py-1.5 rounded-full text-xs font-bold">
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