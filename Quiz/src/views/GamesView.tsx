import { useState, useEffect } from 'react';
import SlideCanvas from '../components/SlideCanvas';
import type { Slide, SlideType } from '../App';
import { ScoreProvider } from '../context/ScoreContext';
import BuzzerStatusBadge from '../components/BuzzerStatusBadge';
import { useBuzzerActive } from '../hooks/useBuzzerActive';
import { useSyncedState } from '../hooks/useSyncedState';

const BUZZER_SLIDE_TYPES = new Set<SlideType>([
  'prova_pulsantiera',
  'img',
  'music',
  'finale_squadre',
  'custom_quiz',
]);

export default function GamesView() {
  const [activeSlide, setActiveSlide] = useState<Slide | null>(null);
  const [nadiaSetup, setNadiaSetup] = useState<any>(null);
  const [maxSetup, setMaxSetup] = useState<any>(null);
  const [broadcastTeamNames, setBroadcastTeamNames] = useState<string[] | null>(null);
  const [syncedTeamNames] = useSyncedState<string[] | null>('playstate_team_names', null);
  const isBuzzerActive = useBuzzerActive();
  const [nadiaActive] = useSyncedState<boolean>('playstate_nadia_active', false);

  const effectiveTeamNames =
    (Array.isArray(broadcastTeamNames) && broadcastTeamNames.length === 3 ? broadcastTeamNames : null) ||
    (Array.isArray(syncedTeamNames) && syncedTeamNames.length === 3 ? syncedTeamNames : null) ||
    undefined;

  const showBuzzerBadge = Boolean(
    nadiaActive || (activeSlide && BUZZER_SLIDE_TYPES.has(activeSlide.type))
  );

  useEffect(() => {
    const isElectron = (window as any).electron !== undefined;
    if (isElectron) {
      const unsubscribe = (window as any).electron.onStateUpdate((state: { activeSlide?: Slide | null, setupStateUpdate?: any, nadiaSetup?: any, maxSetup?: any, teamNames?: string[] }) => {
        if (state.activeSlide !== undefined) {
          setActiveSlide(state.activeSlide);
        }
        if (state.nadiaSetup !== undefined) {
          setNadiaSetup(state.nadiaSetup);
        } else if (state.setupStateUpdate?.nadia) {
          setNadiaSetup(state.setupStateUpdate.nadia);
        }
        if (state.maxSetup !== undefined) {
          setMaxSetup(state.maxSetup);
        } else if (state.setupStateUpdate?.max) {
          setMaxSetup(state.setupStateUpdate.max);
        }
        if (Array.isArray(state.teamNames) && state.teamNames.length === 3) {
          setBroadcastTeamNames(state.teamNames);
        } else if (Array.isArray(state.setupStateUpdate?.punteggi?.nomiSquadre) && state.setupStateUpdate.punteggi.nomiSquadre.length === 3) {
          setBroadcastTeamNames(state.setupStateUpdate.punteggi.nomiSquadre);
        }
      });
      return unsubscribe;
    }
  }, []);

  return (
    <ScoreProvider>
      <div className="fixed inset-0 bg-black overflow-hidden">
        {/* Indicatore stato pulsantiera: visibile solo durante i giochi con prenotazione o Mille e una Nadia */}
        {showBuzzerBadge && (
          <BuzzerStatusBadge
            isActive={isBuzzerActive}
            variant="viewport"
            className="fixed top-3.5 right-4 z-[150]"
          />
        )}

        {activeSlide ? (
          <SlideCanvas
            nadiaSetup={nadiaSetup}
            maxSetup={maxSetup}
            teamNames={effectiveTeamNames}
            slide={
              activeSlide.type === 'password_prescelti'
                ? { ...activeSlide, type: 'password_squadre' }
                : activeSlide
            }
            interactive
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-white/50 text-2xl font-bold">
            In attesa della presentazione...
          </div>
        )}
      </div>
    </ScoreProvider>
  );
}
