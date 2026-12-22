import { useState, useEffect, useMemo, type CSSProperties } from 'react';
import { GameDataProvider } from '../context/GameDataContext';
import type { Slide } from '../App';
import { cloneDefaultData } from '../lib/defaultGameData';
import SlideRenderer from './SlideRenderer';
import StageViewport from './StageViewport';
import { STAGE_H, STAGE_W, type StageMode } from '../hooks/useStageBox';
import MilleEUnaNadiaBoard from './MilleEUnaNadiaBoard';
import MaxBoard from './MaxBoard';
import { useSyncedState } from '../hooks/useSyncedState';
import type { MaxSetup, NadiaSetup, NadiaQuestionItem, QuizSetupState } from '../views/QuizSetupView';
import { sendSerialReset } from '../lib/webSerial';
import { getNadiaQuestionOrder, isValidNadiaOrder, type NadiaAnswerOrder } from '../lib/nadiaUtils';

interface SlideCanvasProps {
  slide: Slide;
  interactive?: boolean;
  className?: string;
  mode?: 'full' | 'thumbnail';
  thumbWidth?: number;
  /** fill = finestra esterna; fit = contenitore 16:9; none = solo canvas 1920×1080 (dentro PresenterPreviewPanel) */
  viewportMode?: StageMode | 'none';
  revealAll?: boolean;
  nadiaSetup?: NadiaSetup;
  nadiaActiveOverride?: boolean;
  maxSetup?: MaxSetup;
  maxActiveOverride?: boolean;
  maxAudioPlaying?: boolean;
  onToggleMaxAudio?: () => void;
  teamNames?: string[];
  isPresenter?: boolean;
  onNadiaOptionClick?: (origIdx: number, isCorrect: boolean) => void;
}

export default function SlideCanvas({
  slide,
  interactive = true,
  className = '',
  mode = 'full',
  thumbWidth = 128,
  viewportMode = 'fit',
  revealAll = false,
  nadiaSetup,
  nadiaActiveOverride,
  maxSetup,
  maxActiveOverride,
  maxAudioPlaying = false,
  onToggleMaxAudio,
  teamNames,
  isPresenter = false,
  onNadiaOptionClick,
}: SlideCanvasProps) {
  const [, setTick] = useState(0);
  const [localSetup, setLocalSetup] = useState<QuizSetupState | null>(() => {
    try {
      const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Stati sincronizzati per Mille e una Nadia e Max
  const [syncedNadiaActive] = useSyncedState<boolean>('playstate_nadia_active', false);
  const nadiaActive = nadiaActiveOverride !== undefined ? nadiaActiveOverride : syncedNadiaActive;
  const [syncedMaxActive] = useSyncedState<boolean>('playstate_max_active', false);
  const maxActive = maxActiveOverride !== undefined ? maxActiveOverride : syncedMaxActive;
  const [nadiaQuestionId] = useSyncedState<string>('playstate_nadia_question_id', '');
  const [nadiaSolutionShown] = useSyncedState<boolean>('playstate_nadia_solution_shown', false);
  const [nadiaBookedTeam, setNadiaBookedTeam] = useSyncedState<number | null>('playstate_nadia_booked_team', null);
  const [nadiaAssignedTeam] = useSyncedState<number | null>('playstate_nadia_assigned_team', null);
  const [, setNadiaErrorTrigger] = useSyncedState<number>('playstate_nadia_error_trigger', 0);
  const [nadiaShuffledOrder] = useSyncedState<[number, number, number]>(
    `playstate_nadia_order_${nadiaQuestionId}`,
    [0, 1, 2]
  );
  const [syncedTeamNames] = useSyncedState<string[] | null>('playstate_team_names', null);

  useEffect(() => {
    const readSetup = () => {
      try {
        const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
        if (saved) {
          setLocalSetup(JSON.parse(saved));
        }
      } catch (e) {
        console.error('Errore lettura setup in SlideCanvas:', e);
      }
    };

    readSetup();
    window.addEventListener('storage', readSetup);
    window.addEventListener('local-storage-update', readSetup);
    return () => {
      window.removeEventListener('storage', readSetup);
      window.removeEventListener('local-storage-update', readSetup);
    };
  }, []);

  const effectiveTeamNames = useMemo<string[]>(() => {
    if (Array.isArray(teamNames) && teamNames.length === 3) return teamNames;
    if (Array.isArray(syncedTeamNames) && syncedTeamNames.length === 3) return syncedTeamNames;
    if (Array.isArray(localSetup?.punteggi?.nomiSquadre) && localSetup.punteggi.nomiSquadre.length === 3) {
      return localSetup.punteggi.nomiSquadre;
    }
    return ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'];
  }, [teamNames, syncedTeamNames, localSetup]);

  const effectiveNadiaSetup = useMemo<NadiaSetup | null>(() => {
    if (nadiaSetup) return nadiaSetup;
    if (localSetup?.nadia) return localSetup.nadia;
    return null;
  }, [nadiaSetup, localSetup]);

  const effectiveMaxSetup = useMemo<MaxSetup>(() => {
    if (maxSetup) return maxSetup;
    if (localSetup?.max) return localSetup.max;
    return { targetBox: 2, targetQuestion: 3, sfondo: '/Icone/sfondi/max_regioni_italia_2052.jpg', audio: '' };
  }, [maxSetup, localSetup]);

  const effectiveNadiaQuestion = useMemo<NadiaQuestionItem | null>(() => {
    if (!effectiveNadiaSetup?.domande || effectiveNadiaSetup.domande.length === 0) {
      return null;
    }
    const found = effectiveNadiaSetup.domande.find((d) => d.id === nadiaQuestionId);
    return found || effectiveNadiaSetup.domande[0];
  }, [effectiveNadiaSetup, nadiaQuestionId]);

  const effectiveNadiaOrder = useMemo<NadiaAnswerOrder>(() => {
    if (effectiveNadiaQuestion && isValidNadiaOrder(effectiveNadiaQuestion.ordineRisposte)) {
      return effectiveNadiaQuestion.ordineRisposte;
    }
    if (nadiaQuestionId && localStorage.getItem(`playstate_nadia_order_${nadiaQuestionId}`) && isValidNadiaOrder(nadiaShuffledOrder)) {
      return nadiaShuffledOrder;
    }
    return getNadiaQuestionOrder(effectiveNadiaQuestion);
  }, [effectiveNadiaQuestion, nadiaQuestionId, nadiaShuffledOrder]);

  useEffect(() => {
    const handleLoaded = () => {
      setTick(t => t + 1);
    };
    window.addEventListener('idb-file-loaded', handleLoaded);
    return () => window.removeEventListener('idb-file-loaded', handleLoaded);
  }, []);

  if (slide.type === 'empty') {
    if (mode === 'thumbnail') {
      const h = (thumbWidth * 9) / 16;
      return (
        <div
          className={`bg-[#1a1a1a] ${className}`}
          style={{ width: thumbWidth, height: h }}
        />
      );
    }
    return (
      <div className={`w-full h-full ${className}`}>
        <div className="w-full h-full flex flex-col items-center justify-center bg-[#1a1a1a] border border-white/10">
          <div className="w-16 h-12 border-2 border-dashed border-white/20 rounded mb-3" />
          <p className="text-white/40 text-sm font-medium">Diapositiva vuota</p>
          <p className="text-white/25 text-xs mt-1">Scegli un gioco dal pannello a destra</p>
        </div>
      </div>
    );
  }

  const data = {
    ...((slide.data as any) ?? cloneDefaultData(slide.type)),
    slideId: slide.id,
  };

  if (mode === 'thumbnail') {
    const thumbScale = thumbWidth / STAGE_W;
    const thumbHeight = (thumbWidth * 9) / 16;
    const stageStyle: CSSProperties = {
      width: STAGE_W,
      height: STAGE_H,
      transform: `scale(${thumbScale})`,
      transformOrigin: 'top left',
    };

    return (
      <div
        className={`overflow-hidden bg-black ${className}`}
        style={{ width: thumbWidth, height: thumbHeight }}
      >
        <div className="pointer-events-none" style={stageStyle}>
          <GameDataProvider key={slide.id} data={data}>
            <SlideRenderer key={slide.id} type={slide.type} interactive={false} revealAll={revealAll} />
          </GameDataProvider>
        </div>
      </div>
    );
  }

  const shouldShowNadia = nadiaActive && effectiveNadiaSetup && effectiveNadiaQuestion;
  const shouldShowMax = maxActive && !shouldShowNadia;

  const stageContent = (
    <GameDataProvider key={slide.id} data={data}>
      <div
        className={interactive ? 'relative' : 'relative pointer-events-none'}
        style={{ width: STAGE_W, height: STAGE_H }}
      >
        <SlideRenderer key={slide.id} type={slide.type} interactive={interactive && !nadiaActive && !maxActive} revealAll={revealAll} isPresenter={isPresenter} />
        {shouldShowMax && (
          <MaxBoard
            maxSetup={effectiveMaxSetup}
            isPresenter={isPresenter}
            interactive={interactive}
            audioPlaying={maxAudioPlaying}
            onToggleAudio={onToggleMaxAudio}
          />
        )}
        {shouldShowNadia && (
          <MilleEUnaNadiaBoard
            nadiaSetup={effectiveNadiaSetup}
            question={effectiveNadiaQuestion}
            shuffledOrder={effectiveNadiaOrder}
            solutionShown={nadiaSolutionShown}
            isPresenter={isPresenter}
            bookedTeam={nadiaBookedTeam}
            assignedTeam={nadiaAssignedTeam}
            teamNames={effectiveTeamNames}
            onCancelBooking={() => {
              const teamToExcl = nadiaBookedTeam;
              setNadiaErrorTrigger(Date.now());
              setNadiaBookedTeam(null);
              sendSerialReset();
              if (teamToExcl !== null) {
                const savedExcl = localStorage.getItem('playstate_nadia_excluded_teams');
                let currentExcl: number[] = [];
                try {
                  if (savedExcl) currentExcl = JSON.parse(savedExcl);
                } catch (e) {}
                if (!currentExcl.includes(teamToExcl)) {
                  const nextExcl = [...currentExcl, teamToExcl];
                  localStorage.setItem('playstate_nadia_excluded_teams', JSON.stringify(nextExcl));
                  window.dispatchEvent(new CustomEvent('local-storage-update', {
                    detail: { key: 'playstate_nadia_excluded_teams', value: JSON.stringify(nextExcl) }
                  }));
                  if ((window as any).electron?.broadcastState) {
                    (window as any).electron.broadcastState({
                      localStorageUpdate: { key: 'playstate_nadia_excluded_teams', value: JSON.stringify(nextExcl) }
                    });
                  }
                }
              }
            }}
            onOptionClick={onNadiaOptionClick}
          />
        )}
      </div>
    </GameDataProvider>
  );

  if (viewportMode === 'none') {
    return <div className={`w-full h-full ${className}`}>{stageContent}</div>;
  }

  return (
    <div className={`w-full h-full ${className}`}>
      <StageViewport interactive={interactive} mode={viewportMode}>
        {stageContent}
      </StageViewport>
    </div>
  );
}
