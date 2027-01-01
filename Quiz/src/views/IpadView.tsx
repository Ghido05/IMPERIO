import { useState, useEffect, useRef, useCallback, useMemo, Component, type ErrorInfo, type ReactNode } from 'react';
import PasswordPresceltiBoard from '../Gioco password_prescelti_Board';
import MilleEUnaNadiaBoard from '../components/MilleEUnaNadiaBoard';
import { useSyncedState } from '../hooks/useSyncedState';
import { GameDataProvider } from '../context/GameDataContext';
import { cloneDefaultData } from '../lib/defaultGameData';
import type { Slide } from '../App';
import SlideCanvas from '../components/SlideCanvas';
import { ScoreProvider, useScores } from '../context/ScoreContext';
import { formatScoreNumber } from '../lib/formatUtils';
import { assetUrl } from '../lib/assetUrl';
import { getNadiaQuestionOrder, isValidNadiaOrder } from '../lib/nadiaUtils';
import { getPasswordBox3StarterIdx, getPasswordTurnSequence } from '../lib/passwordUtils';
import { resolveGameSlots, getModuleMeta, applyGameSlotsToState } from '../lib/gameRegistry';
import {
  buildScalettaFromSetupState,
  computeScalettaTimingStatus,
  formatClockTime,
  resolveCurrentScalettaItemId,
  type ScalettaResult,
} from '../lib/scalettaUtils';
import StageViewport from '../components/StageViewport';
import { STAGE_W, STAGE_H } from '../hooks/useStageBox';
import DjLaunchpadPanel from '../components/DjLaunchpadPanel';
import { DEFAULT_LAUNCHPAD_PADS, type DjPadConfig } from '../lib/djSoundEngine';
import {
  type LaunchpadCommand,
  sanitizePadForTransport,
  sanitizePadsForRemote,
} from '../lib/launchpadSync';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class IpadErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error in iPad View:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center">
          <div className="bg-slate-900 border border-red-500/30 rounded-2xl p-8 max-w-lg shadow-2xl">
            <span className="text-4xl mb-4 block">⚠️</span>
            <h1 className="text-xl font-bold text-red-400 mb-2">Si è verificato un errore su iPad</h1>
            <p className="text-xs text-slate-400 mb-4 font-mono break-all">
              {this.state.error?.message || 'Errore di rendering.'}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-bold rounded-lg transition-all cursor-pointer"
            >
              Ricarica Pagina
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function IpadContent() {
  const [slides, setSlides] = useState<Slide[]>([]);
  const [activeSlide, setActiveSlide] = useState<Slide | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [setupState, setSetupState] = useState<any>(null);
  const [bookedTeam, setBookedTeam] = useState<number | null>(null);
  const [showLaunchpad, setShowLaunchpad] = useState<boolean>(false);
  const [launchpadPlayingIds, setLaunchpadPlayingIds] = useState<string[]>([]);
  const [launchpadMasterVol, setLaunchpadMasterVol] = useState<number>(0.9);
  const [launchpadPads, setLaunchpadPads] = useState<DjPadConfig[]>(DEFAULT_LAUNCHPAD_PADS);
  const wsRef = useRef<WebSocket | null>(null);
  const lastVolumeSentAtRef = useRef<number>(0);

  const { scores, bonuses } = useScores();

  const IPAD_BONUS_CONFIGS = [
    { key: 'dado', label: 'Dado', emoji: '🎲' },
    { key: 'switch', label: 'Switch', emoji: '🔄' },
    { key: 'arco', label: 'Arco', emoji: '🏹' },
    { key: 'scudo', label: 'Scudo', emoji: '🛡️' },
  ];

  // Carica configurazione setup per i nomi squadre reattivamente
  useEffect(() => {
    const loadSetup = () => {
      const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
      if (saved) {
        try {
          setSetupState(JSON.parse(saved));
        } catch (e) {
          console.error('Error parsing setup state in iPad:', e);
        }
      }
    };

    loadSetup();
    
    const handleStorageChange = (e: any) => {
      const key = e.key || (e.detail && e.detail.key);
      if (key === 'imperio_quiz_setup_config_v1') {
        loadSetup();
      }
    };
    
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('local-storage-update', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('local-storage-update', handleStorageChange);
    };
  }, []);

  const [syncedTeamNames] = useSyncedState<string[] | null>('playstate_team_names', null);
  const teamNames =
    (Array.isArray(syncedTeamNames) && syncedTeamNames.length === 3 ? syncedTeamNames : null) ||
    setupState?.punteggi?.nomiSquadre ||
    ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'];

  useEffect(() => {
    const checkBooking = () => {
      const currentSlideId = activeSlide?.id ?? 'password_prescelti';
      const currentSlideType = activeSlide?.type;
      
      const activeBoxVal = localStorage.getItem('playstate_active_box') || '1';
      const activeQuestionVal = localStorage.getItem('playstate_active_question') || '1';
      const activeBox = parseInt(activeBoxVal, 10);
      const activeQuestion = parseInt(activeQuestionVal, 10);
      const resolvedSlots = setupState ? resolveGameSlots(setupState) : [];
      const activeSlot = activeBox >= 1 ? resolvedSlots[activeBox - 1] || null : null;
      const activeModule = activeSlot?.moduleType || null;

      // Se siamo nei giochi password, la squadra di turno attiva è definita da password_current_team
      if (
        currentSlideType === 'password_prescelti' ||
        currentSlideType === 'password_squadre' ||
        activeModule === 'password'
      ) {
        const mancheStored = localStorage.getItem('password_current_manche');
        const mancheIdx = mancheStored && mancheStored !== 'null'
          ? parseInt(mancheStored, 10)
          : Math.max(0, activeQuestion - 1);
        const val =
          localStorage.getItem(`password_current_team_m${mancheIdx}`) ||
          localStorage.getItem('password_current_team');
        if (val && val !== 'null') {
          setBookedTeam(parseInt(val, 10));
        } else {
          const starterIdx = getPasswordBox3StarterIdx(scores);
          setBookedTeam(getPasswordTurnSequence(mancheIdx, starterIdx)[0]);
        }
        return;
      }

      // Se siamo nei giochi a classifica / classifica musicale
      if (
        activeModule === 'classifiche' ||
        currentSlideType === 'classifica' ||
        currentSlideType === 'classifica_musicale'
      ) {
        const val = localStorage.getItem('playstate_box2_active_team_idx');
        if (val && val !== 'null') {
          setBookedTeam(parseInt(val, 10) + 1);
          return;
        }

        const starterVal = localStorage.getItem('playstate_box2_starter_idx');
        if (starterVal && starterVal !== 'null') {
          const starter = parseInt(starterVal, 10);
          const questionStarterIdx = (starter + (activeQuestion - 1)) % 3;
          setBookedTeam(questionStarterIdx + 1);
          return;
        }

        if (scores && scores.length > 0) {
          let lowestIdx = 0;
          for (let i = 1; i < scores.length; i++) {
            if (Number(scores[i]) < Number(scores[lowestIdx])) {
              lowestIdx = i;
            }
          }
          const questionStarterIdx = (lowestIdx + (activeQuestion - 1)) % 3;
          setBookedTeam(questionStarterIdx + 1);
        } else {
          setBookedTeam(null);
        }
        return;
      }

      // Se Nadia è attiva
      const isNadiaActive = localStorage.getItem('playstate_nadia_active') === 'true';
      if (isNadiaActive) {
        const nadiaBooked = localStorage.getItem('playstate_nadia_booked_team');
        if (nadiaBooked && nadiaBooked !== 'null') {
          setBookedTeam(parseInt(nadiaBooked, 10));
          return;
        }
        setBookedTeam(null);
        return;
      }

      // Se siamo in Frase con tempo
      if (activeModule === 'frase_tempo' || currentSlideType === 'gioco_frase_tempo' || (currentSlideId && currentSlideId.includes('frase'))) {
        const winTeamVal = localStorage.getItem(`playstate_box4_winning_team`);
        if (winTeamVal && winTeamVal !== 'null') {
          setBookedTeam(parseInt(winTeamVal, 10) + 1);
          return;
        }
        const buzzerVal = localStorage.getItem(`playstate_box4_booked_team`) || localStorage.getItem(`playstate_box4_q1_booked_team`);
        if (buzzerVal && buzzerVal !== 'null') {
          setBookedTeam(parseInt(buzzerVal, 10));
          return;
        }
        setBookedTeam(null);
        return;
      }

      const key = `playstate_${currentSlideId}_booked_team`;
      const val = localStorage.getItem(key);
      if (val && val !== 'null') {
        setBookedTeam(parseInt(val, 10));
      } else {
        const box1ActiveQ = localStorage.getItem('playstate_active_question') || '1';
        const box1Key = `playstate_box${activeBox}_q${box1ActiveQ}_booked_team`;
        const box1Val = localStorage.getItem(box1Key);
        if (box1Val && box1Val !== 'null') {
          setBookedTeam(parseInt(box1Val, 10));
        } else {
          setBookedTeam(null);
        }
      }
    };

    checkBooking();

    const handleStorage = () => {
      checkBooking();
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('local-storage-update', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('local-storage-update', handleStorage);
    };
  }, [activeSlide, scores]);

  const isS1Booked = bookedTeam === 1;
  const isS2Booked = bookedTeam === 2;
  const isS3Booked = bookedTeam === 3;

  // Sync state over WebSocket
  useEffect(() => {
    const wsPort = (window.location.port === '5173' || !window.location.port) ? '3001' : window.location.port;
    let deviceId = '';
    try {
      deviceId = sessionStorage.getItem('imperio_device_id') || '';
      if (!deviceId) {
        deviceId = 'ipad_' + Math.random().toString(36).slice(2, 10);
        sessionStorage.setItem('imperio_device_id', deviceId);
      }
    } catch {}
    const socketUrl = `ws://${window.location.hostname}:${wsPort}/ws${deviceId ? `?deviceId=${deviceId}` : ''}`;
    
    console.log(`iPad connecting to WebSocket: ${socketUrl}`);
    let ws: WebSocket | null = null;
    let reconnectTimeout: any;

    const originalSetItem = Storage.prototype.setItem;
    const originalRemoveItem = Storage.prototype.removeItem;

    const isIncomingSyncKey = (key: string) => {
      return (
        key.startsWith('password_') || 
        key.startsWith('playstate_') || 
        key.startsWith('note_presentatore_') ||
        key === 'imperio_quiz_scores' || 
        key === 'imperio_quiz_setup_config_v1'
      );
    };

    const isOutgoingSyncKey = (key: string) => {
      return (
        key.startsWith('password_') || 
        key.startsWith('playstate_') || 
        key.startsWith('note_presentatore_') ||
        key === 'imperio_quiz_scores' ||
        key === 'imperio_quiz_setup_config_v1'
      );
    };

    // Setup local storage override to send changes to Mac
    Storage.prototype.setItem = function (key: string, value: string) {
      originalSetItem.call(this, key, value);
      if (isOutgoingSyncKey(key)) {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: 'local-storage-update',
            data: { key, value }
          }));
        }
      }
    };

    Storage.prototype.removeItem = function (key: string) {
      originalRemoveItem.call(this, key);
      if (isOutgoingSyncKey(key)) {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({
            type: 'local-storage-update',
            data: { key, value: null }
          }));
        }
      }
    };

    function connect() {
      try {
        ws = new WebSocket(socketUrl);
        wsRef.current = ws;
      } catch (err) {
        console.error('Failed to instantiate WebSocket:', err);
        reconnectTimeout = setTimeout(connect, 2000);
        return;
      }

      ws.onopen = () => {
        console.log('Connected to Mac Server');
        wsRef.current = ws;
        setWsConnected(true);
        if (ws) ws.send(JSON.stringify({ type: 'request-state' }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          
          if (msg.type === 'init-state') {
            const {
              slides: serverSlides,
              localStorage: serverLocalStorage,
              activeSlide: serverActiveSlide,
              setupConfig: serverSetupConfig,
              launchpadState,
              launchpadPads: serverLaunchpadPads,
            } = msg.data;
            if (serverSlides) {
              setSlides(serverSlides);
            }
            if (serverActiveSlide !== undefined) {
              setActiveSlide(serverActiveSlide);
            }
            if (serverSetupConfig) {
              setSetupState(serverSetupConfig);
            }
            if (launchpadState) {
              if (Array.isArray(launchpadState.playingPadIds)) {
                setLaunchpadPlayingIds(launchpadState.playingPadIds);
              }
              if (typeof launchpadState.masterVolume === 'number') {
                setLaunchpadMasterVol(launchpadState.masterVolume);
              }
            }
            if (Array.isArray(serverLaunchpadPads) && serverLaunchpadPads.length === 12) {
              setLaunchpadPads(serverLaunchpadPads);
            }
            if (serverLocalStorage) {
              Object.entries(serverLocalStorage).forEach(([key, value]) => {
                if (isIncomingSyncKey(key)) {
                  if (value === null || value === undefined) {
                    originalRemoveItem.call(localStorage, key);
                  } else {
                    originalSetItem.call(localStorage, key, value as string);
                  }

                  try {
                    const storageEvent = new StorageEvent('storage', {
                      key,
                      newValue: value === undefined ? null : (value as string | null),
                      storageArea: localStorage,
                    });
                    window.dispatchEvent(storageEvent);
                  } catch (e) {
                    try {
                      const event = document.createEvent('StorageEvent');
                      (event as any).initStorageEvent('storage', false, false, key, null, value === undefined ? null : (value as string | null), window.location.href, localStorage);
                      window.dispatchEvent(event);
                    } catch (err) {
                      // ignore
                    }
                  }

                  try {
                    window.dispatchEvent(new CustomEvent('local-storage-update', {
                      detail: { key, value }
                    }));
                  } catch (e) {
                    // ignore
                  }
                }
              });
              
              try {
                window.dispatchEvent(new Event('storage'));
              } catch (e) {
                // ignore
              }
              try {
                window.dispatchEvent(new CustomEvent('local-storage-update', {
                  detail: { key: 'all' }
                }));
              } catch (e) {
                // ignore
              }
            }
          } else if (msg.type === 'state-update') {
            const { slides: serverSlides, activeSlide: serverActiveSlide, setupStateUpdate } = msg.data;
            if (serverSlides) {
              setSlides(serverSlides);
            }
            if (serverActiveSlide !== undefined) {
              setActiveSlide(serverActiveSlide);
            }
            if (setupStateUpdate) {
              setSetupState(setupStateUpdate);
            }
          } else if (msg.type === 'local-storage-update') {
            const { key, value } = msg.data;
            if (isIncomingSyncKey(key)) {
              if (value === null || value === undefined) {
                originalRemoveItem.call(localStorage, key);
              } else {
                originalSetItem.call(localStorage, key, value);
              }
              
              try {
                const storageEvent = new StorageEvent('storage', {
                  key,
                  newValue: value,
                  storageArea: localStorage,
                });
                window.dispatchEvent(storageEvent);
              } catch (e) {
                try {
                  const event = document.createEvent('StorageEvent');
                  (event as any).initStorageEvent('storage', false, false, key, null, value, window.location.href, localStorage);
                  window.dispatchEvent(event);
                } catch (err) {
                  // ignore
                }
              }
              
              try {
                window.dispatchEvent(new CustomEvent('local-storage-update', {
                  detail: { key, value }
                }));
              } catch (e) {
                // ignore
              }
            }
          } else if (msg.type === 'launchpad-state') {
            if (Array.isArray(msg.data?.playingPadIds)) {
              setLaunchpadPlayingIds(msg.data.playingPadIds);
            }
            if (
              typeof msg.data?.masterVolume === 'number' &&
              Date.now() - lastVolumeSentAtRef.current > 300
            ) {
              setLaunchpadMasterVol(msg.data.masterVolume);
            }
          } else if (msg.type === 'launchpad-pads-update') {
            if (Array.isArray(msg.data?.pads) && msg.data.pads.length === 12) {
              setLaunchpadPads(msg.data.pads);
            }
          }
        } catch (err) {
          console.error('Error parsing WS message:', err);
        }
      };

      ws.onclose = () => {
        console.log('Disconnected from Mac Server, reconnecting...');
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        setWsConnected(false);
        reconnectTimeout = setTimeout(connect, 2000);
      };

      ws.onerror = (err) => {
        console.error('WebSocket error:', err);
        if (ws) {
          try { ws.close(); } catch(e){}
        }
      };
    }

    connect();

    return () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      if (ws) {
        try { ws.close(); } catch(e){}
      }
      clearTimeout(reconnectTimeout);
      Storage.prototype.setItem = originalSetItem;
      Storage.prototype.removeItem = originalRemoveItem;
    };
  }, []);

  const sendLaunchpadCommand = useCallback((cmd: LaunchpadCommand) => {
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'launchpad-command', data: cmd }));
    }
  }, []);

  const handleRemoteTriggerPad = useCallback((pad: DjPadConfig) => {
    sendLaunchpadCommand({
      action: 'trigger',
      padId: pad.id,
      pad: sanitizePadForTransport(pad),
    });
  }, [sendLaunchpadCommand]);

  const handleRemoteStopAll = useCallback(() => {
    sendLaunchpadCommand({ action: 'stopAll' });
  }, [sendLaunchpadCommand]);

  const handleRemoteVolumeChange = useCallback((volume: number) => {
    lastVolumeSentAtRef.current = Date.now();
    setLaunchpadMasterVol(volume);
    sendLaunchpadCommand({ action: 'setMasterVolume', volume });
  }, [sendLaunchpadCommand]);

  const handleRemotePadsChange = useCallback((nextPads: DjPadConfig[]) => {
    setLaunchpadPads(sanitizePadsForRemote(nextPads));
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'launchpad-pads-update', data: { pads: nextPads } }));
    }
  }, []);

  // Stati sincronizzati per Mille e una Nadia
  const [nadiaActive] = useSyncedState<boolean>('playstate_nadia_active', false);
  const [nadiaQuestionId] = useSyncedState<string>('playstate_nadia_question_id', '');
  const [nadiaSolutionShown] = useSyncedState<boolean>('playstate_nadia_solution_shown', false);
  const [nadiaBookedTeam] = useSyncedState<number | null>('playstate_nadia_booked_team', null);
  const [nadiaAssignedTeam] = useSyncedState<number | null>('playstate_nadia_assigned_team', null);
  const [nadiaShuffledOrder] = useSyncedState<[number, number, number]>(
    `playstate_nadia_order_${nadiaQuestionId}`,
    [0, 1, 2]
  );

  // Stati sincronizzati per orario & ritardo sulla scaletta
  const [syncedActiveBox] = useSyncedState<number>('playstate_active_box', 0);
  const [syncedActiveQuestion] = useSyncedState<number>('playstate_active_question', 1);
  const [syncedScalettaSnapshot] = useSyncedState<ScalettaResult | null>('playstate_scaletta_snapshot', null);
  const [syncedScalettaStepKey] = useSyncedState<string>('playstate_scaletta_step_key', '');
  const [syncedScalettaStepEnteredAt] = useSyncedState<number | null>('playstate_scaletta_step_entered_at', null);

  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [showScalettaPopover, setShowScalettaPopover] = useState<boolean>(false);
  const localStepEntryRef = useRef<{ key: string; at: number }>({ key: '', at: Date.now() });

  useEffect(() => {
    const id = window.setInterval(() => setNowTickMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const effectiveScaletta = useMemo(
    () => syncedScalettaSnapshot || buildScalettaFromSetupState(setupState),
    [syncedScalettaSnapshot, setupState]
  );

  const currentScalettaItemId = useMemo(
    () =>
      resolveCurrentScalettaItemId({
        activeBox: Number.isFinite(syncedActiveBox) ? syncedActiveBox : 0,
        activeQuestion: Number.isFinite(syncedActiveQuestion) ? syncedActiveQuestion : 1,
        nadiaActive,
        nadiaQuestionId,
        scaletta: effectiveScaletta,
      }),
    [syncedActiveBox, syncedActiveQuestion, nadiaActive, nadiaQuestionId, effectiveScaletta]
  );

  useEffect(() => {
    const fallbackKey = currentScalettaItemId || `box${syncedActiveBox}_q${syncedActiveQuestion}`;
    if (localStepEntryRef.current.key !== fallbackKey) {
      localStepEntryRef.current = { key: fallbackKey, at: Date.now() };
    }
  }, [currentScalettaItemId, syncedActiveBox, syncedActiveQuestion]);

  const scalettaTiming = useMemo(() => {
    const nowDate = new Date(nowTickMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    const clockStr = `${pad(nowDate.getHours())}:${pad(nowDate.getMinutes())}`;
    const clockWithSecStr = `${clockStr}:${pad(nowDate.getSeconds())}`;

    if (!effectiveScaletta) {
      return {
        hasScaletta: false as const,
        clockStr,
        clockWithSecStr,
      };
    }

    const expectedKey = currentScalettaItemId || `box${syncedActiveBox}_q${syncedActiveQuestion}`;
    const useSyncedEntry =
      syncedScalettaStepKey === expectedKey &&
      typeof syncedScalettaStepEnteredAt === 'number' &&
      syncedScalettaStepEnteredAt > 0;
    const enteredAtMs = useSyncedEntry
      ? syncedScalettaStepEnteredAt
      : localStepEntryRef.current.key === expectedKey
      ? localStepEntryRef.current.at
      : null;

    const timing = computeScalettaTimingStatus({
      scaletta: effectiveScaletta,
      currentItemId: currentScalettaItemId,
      nowDate,
      itemEnteredAtMs: enteredAtMs,
    });

    return {
      hasScaletta: true as const,
      ...timing,
    };
  }, [
    nowTickMs,
    effectiveScaletta,
    currentScalettaItemId,
    syncedActiveBox,
    syncedActiveQuestion,
    syncedScalettaStepKey,
    syncedScalettaStepEnteredAt,
  ]);

  const effectiveNadiaSetup = setupState?.nadia || null;
  const effectiveNadiaQuestion = (effectiveNadiaSetup?.domande || []).find((d: any) => d.id === nadiaQuestionId) || effectiveNadiaSetup?.domande?.[0] || null;
  const effectiveNadiaOrder =
    nadiaQuestionId && localStorage.getItem(`playstate_nadia_order_${nadiaQuestionId}`) && isValidNadiaOrder(nadiaShuffledOrder)
      ? nadiaShuffledOrder
      : getNadiaQuestionOrder(effectiveNadiaQuestion);

  // Trova la slide password_prescelti all'interno del progetto per caricarne i dati
  const presceltiSlide = slides.find(s => s.type === 'password_prescelti');
  const presceltiData = {
    ...((presceltiSlide?.data as any) ?? cloneDefaultData('password_prescelti')),
    slideId: presceltiSlide?.id ?? 'password_prescelti'
  };

  // Nel Gioco 3 (Password), l'iPad deve SEMPRE mostrare la visuale dei Prescelti / Conduttore
  const isPasswordGame = activeSlide?.type === 'password_squadre' || activeSlide?.type === 'password_prescelti';

  // Determina se mostrare un altro gioco con soluzioni (tutti gli altri giochi tranne password, empty e classifica)
  const showSolutionGames = activeSlide && 
    !isPasswordGame && 
    activeSlide.type !== 'empty' && 
    activeSlide.type !== 'classifica_generale';

  let mainContent = null;

  if (showLaunchpad) {
    mainContent = (
      <div className="w-full h-full flex items-center justify-center bg-[#14141b] p-1">
        <DjLaunchpadPanel
          onBackToScores={() => setShowLaunchpad(false)}
          remoteMode={true}
          remoteConnected={wsConnected}
          remotePlayingPadIds={launchpadPlayingIds}
          remoteMasterVolume={launchpadMasterVol}
          remotePads={launchpadPads}
          onRemoteTriggerPad={handleRemoteTriggerPad}
          onRemoteStopAll={handleRemoteStopAll}
          onRemoteMasterVolumeChange={handleRemoteVolumeChange}
          onRemotePadsChange={handleRemotePadsChange}
        />
      </div>
    );
  } else if (nadiaActive && effectiveNadiaSetup && effectiveNadiaQuestion) {
    mainContent = (
      <div className="w-full h-full flex items-center justify-center bg-black relative overflow-hidden">
        <StageViewport mode="fit" interactive={false}>
          <div className="relative" style={{ width: STAGE_W, height: STAGE_H }}>
            <MilleEUnaNadiaBoard
              nadiaSetup={effectiveNadiaSetup}
              question={effectiveNadiaQuestion}
              shuffledOrder={effectiveNadiaOrder}
              solutionShown={nadiaSolutionShown}
              isPresenter={true}
              bookedTeam={nadiaBookedTeam}
              assignedTeam={nadiaAssignedTeam}
              teamNames={teamNames}
            />
          </div>
        </StageViewport>
      </div>
    );
  } else if (isPasswordGame && activeSlide) {
    const passwordData = {
      ...((activeSlide.data as any) ?? presceltiData),
      slideId: activeSlide.id ?? presceltiData.slideId
    };
    mainContent = (
      <GameDataProvider data={passwordData}>
        <PasswordPresceltiBoard interactive={true} ipadMode={true} />
      </GameDataProvider>
    );
  } else if (showSolutionGames && activeSlide) {
    mainContent = (
      <div className="w-full h-full flex items-center justify-center bg-black">
        <SlideCanvas slide={activeSlide} interactive={false} revealAll={true} nadiaSetup={effectiveNadiaSetup} teamNames={teamNames} />
      </div>
    );
  } else {
    mainContent = (
      <GameDataProvider data={presceltiData}>
        <PasswordPresceltiBoard interactive={true} ipadMode={true} />
      </GameDataProvider>
    );
  }

  // Calcolo dinamico del contesto per le Note del Presentatore (per ogni gioco e per ogni manche/domanda/frase)
  const activeBoxVal = localStorage.getItem('playstate_active_box') || '1';
  const activeQuestionVal = localStorage.getItem('playstate_active_question') || '1';
  const activeBox = parseInt(activeBoxVal, 10);
  const activeQuestion = parseInt(activeQuestionVal, 10);
  const currentSlideId = activeSlide?.id ?? '';

  const getActiveNoteContext = () => {
    // 0. Box 0: Scenetta, Sigle, Squadre, Pulsantiera, Spiegazione Fasi e Nadia
    if (activeBox === 0 || currentSlideId.startsWith('box0_')) {
      let label = 'BOX 0 — Scenetta (Regole)';
      let note = setupState?.box0?.scenetta?.notePresentatore || '';
      if (activeQuestion === 2 || currentSlideId === 'box0_presigla') {
        label = 'BOX 0 — Video Pre-Sigla';
        note = setupState?.box0?.videoPreSiglaNote ?? 'Video Pre-Sigla prima dell’apertura ufficiale';
      } else if (activeQuestion === 3 || currentSlideId === 'box0_sigla') {
        label = 'BOX 0 — Video Sigla';
        note = setupState?.box0?.videoSiglaNote ?? 'Sigla ufficiale di inizio torneo';
      } else if (activeQuestion === 4 || currentSlideId === 'box0_squadre') {
        label = 'BOX 0 — Presentazione Squadre & Coppa';
        note = setupState?.box0?.presentazioneSquadre?.notePresentatore || 'Presentazione ufficiale delle tre squadre e ingresso solenne della Coppa';
      } else if (activeQuestion === 5 || currentSlideId === 'box0_pulsantiera') {
        label = 'BOX 0 — Prova Pulsantiera';
        note = setupState?.box0?.provaPulsantiera?.notePresentatore || 'Test dei 3 pulsanti digitali e fisici prima delle sfide';
      } else if (currentSlideId === 'box0_spiegazione' || (currentSlideId !== 'box0_nadia' && activeQuestion === 6)) {
        label = 'BOX 0 — Video Spiegazione Fasi';
        note = 'Spiegazione del regolamento globale, delle 3 fasi e del podio finale';
      } else if (currentSlideId === 'box0_nadia' || (currentSlideId !== 'box0_spiegazione' && activeQuestion === 7)) {
        label = 'BOX 0 — Introduzione Nadia';
        note = setupState?.box0?.introduzioneNadia?.notePresentatore || 'Introduzione di Nadia, spiegazione del gettone e delle modalità di invocazione';
      }
      return {
        box: 0,
        question: activeQuestion,
        label,
        note,
        saveKey: null
      };
    }

    const resolvedSlots = setupState ? resolveGameSlots(setupState) : [];
    const activeSlot = activeBox >= 1 ? resolvedSlots[activeBox - 1] || null : null;
    const activeModule = activeSlot?.moduleType || null;
    const activeMeta = activeSlot ? getModuleMeta(activeSlot.moduleType) : null;
    const activeTitle = activeSlot?.titolo || activeMeta?.name || `Box ${activeBox}`;

    // 0b. Mappa dell'Isola e Spiegazione Gioco (prima della Domanda #1)
    if (activeQuestion === 0 || currentSlideId.endsWith('_mappa_spiegazione') || currentSlideId.endsWith('_video_spiegazione')) {
      return {
        box: activeBox,
        question: 0,
        label: `BOX ${activeBox} — 🗺️ Mappa & Spiegazione (${activeTitle})`,
        note: (activeSlide?.data as any)?.notePresentatore || `Mappa dell'Isola e Spiegazione per il Box ${activeBox}`,
        saveKey: null
      };
    }

    if (activeSlot && activeModule === 'nessuno') {
      const slotData = (activeSlot.data || {}) as any;
      const qNum = activeQuestion;
      const note = slotData?.questions?.[qNum]?.notePresentatore ?? '';
      return {
        box: activeBox,
        question: qNum,
        label: `BOX ${activeBox} (${activeTitle}) — Domanda ${qNum}`,
        note,
        saveKey: { slotIndex: activeBox - 1, moduleType: 'nessuno' as const, qNum }
      };
    }

    if (activeSlot && activeModule === 'classifiche') {
      const slotData = (activeSlot.data || {}) as any;
      const qNum = activeQuestion;
      const note = slotData?.questions?.[qNum]?.notePresentatore ?? '';
      return {
        box: activeBox,
        question: qNum,
        label: `BOX ${activeBox} (${activeTitle}) — Domanda ${qNum}`,
        note,
        saveKey: { slotIndex: activeBox - 1, moduleType: 'classifiche' as const, qNum }
      };
    }

    if (isPasswordGame || (activeSlot && activeModule === 'password')) {
      const slotData = (activeSlot?.data || setupState?.gioco3 || {}) as any;
      const mancheStored = localStorage.getItem('password_current_manche');
      const mancheIdx = mancheStored ? parseInt(mancheStored, 10) : (activeQuestion - 1);
      const mancheNum = Math.min(Math.max(mancheIdx + 1, 1), 3);
      const note = slotData?.questions?.[mancheNum]?.notePresentatore ?? '';
      return {
        box: activeBox,
        question: mancheNum,
        label: `BOX ${activeBox} (${activeTitle}) — Manche ${mancheNum}`,
        note,
        saveKey: { slotIndex: activeBox - 1, moduleType: 'password' as const, qNum: mancheNum }
      };
    }

    if (activeSlot && activeModule === 'frase_tempo') {
      const slotData = (activeSlot.data || {}) as any;
      const storedIdx = localStorage.getItem(`playstate_${currentSlideId}_index`) ||
                        localStorage.getItem('playstate_gioco_frase_tempo_index') ||
                        localStorage.getItem(`playstate_box${activeBox}_index`) || '0';
      const phraseIdx = parseInt(storedIdx, 10) || 0;
      const frasi = slotData?.frasi || [];
      const note = frasi[phraseIdx]?.notePresentatore ?? slotData?.notePresentatore ?? '';
      return {
        box: activeBox,
        question: phraseIdx + 1,
        label: `BOX ${activeBox} (${activeTitle}) — Frase ${phraseIdx + 1}`,
        note,
        saveKey: { slotIndex: activeBox - 1, moduleType: 'frase_tempo' as const, phraseIdx }
      };
    }

    if (activeSlot && activeModule === 'cruciverba') {
      const slotData = (activeSlot.data || {}) as any;
      const lvIdx = Math.max(0, activeQuestion - 1);
      const note = slotData?.livelli?.[lvIdx]?.notePresentatore ?? '';
      return {
        box: activeBox,
        question: activeQuestion,
        label: `BOX ${activeBox} (${activeTitle}) — Livello ${activeQuestion}`,
        note,
        saveKey: { slotIndex: activeBox - 1, moduleType: 'cruciverba' as const, qNum: lvIdx }
      };
    }

    if (activeSlot && activeModule === 'custom_quiz') {
      const slotData = (activeSlot.data || {}) as any;
      const qIdx = Math.max(0, activeQuestion - 1);
      const note = slotData?.domande?.[qIdx]?.notePresentatore ?? '';
      return {
        box: activeBox,
        question: activeQuestion,
        label: `BOX ${activeBox} (${activeTitle}) — Domanda ${activeQuestion}`,
        note,
        saveKey: { slotIndex: activeBox - 1, moduleType: 'custom_quiz' as const, qNum: qIdx }
      };
    }

    if (activeSlot && activeModule === 'battaglia_navale') {
      const slotData = (activeSlot.data || {}) as any;
      const mIdx = Math.max(0, activeQuestion - 1);
      const note = slotData?.manches?.[mIdx]?.notePresentatore ?? '';
      return {
        box: activeBox,
        question: activeQuestion,
        label: `BOX ${activeBox} (${activeTitle}) — Manche ${activeQuestion}`,
        note,
        saveKey: { slotIndex: activeBox - 1, moduleType: 'battaglia_navale' as const, qNum: mIdx }
      };
    }

    // Fallback: da activeSlide data
    const dataNote = (activeSlide?.data as any)?.notePresentatore || '';
    return {
      box: activeBox,
      question: activeQuestion,
      label: activeSlide?.id || 'Note Presentatore',
      note: dataNote,
      saveKey: null
    };
  };

  const noteContext = getActiveNoteContext();
  const [noteText, setNoteText] = useState<string>('');
  const [isEditingNote, setIsEditingNote] = useState<boolean>(false);

  // Sincronizza il testo della nota quando cambia slide, manche o configurazione
  useEffect(() => {
    if (!isEditingNote) {
      setNoteText(noteContext.note || '');
    }
  }, [noteContext.label, noteContext.note, isEditingNote]);

  const handleNoteSave = () => {
    setIsEditingNote(false);
    if (!noteContext.saveKey || !setupState) return;

    const sk = noteContext.saveKey as any;
    const cloned = JSON.parse(JSON.stringify(setupState));
    const slots = resolveGameSlots(cloned);
    const slot = slots[sk.slotIndex];
    if (!slot) return;
    const d = (slot.data || {}) as any;

    if (sk.moduleType === 'nessuno' || sk.moduleType === 'classifiche' || sk.moduleType === 'password') {
      if (!d.questions) d.questions = {};
      if (!d.questions[sk.qNum]) d.questions[sk.qNum] = {};
      d.questions[sk.qNum].notePresentatore = noteText;
    } else if (sk.moduleType === 'frase_tempo') {
      if (!d.frasi) d.frasi = [];
      const pIdx = sk.phraseIdx;
      if (d.frasi[pIdx]) {
        if (typeof d.frasi[pIdx] === 'string') {
          d.frasi[pIdx] = { testo: d.frasi[pIdx], notePresentatore: noteText };
        } else {
          d.frasi[pIdx].notePresentatore = noteText;
        }
      }
    } else if (sk.moduleType === 'cruciverba') {
      if (Array.isArray(d.livelli) && d.livelli[sk.qNum]) {
        d.livelli[sk.qNum].notePresentatore = noteText;
      }
    } else if (sk.moduleType === 'custom_quiz') {
      if (Array.isArray(d.domande) && d.domande[sk.qNum]) {
        d.domande[sk.qNum].notePresentatore = noteText;
      }
    } else if (sk.moduleType === 'battaglia_navale') {
      if (Array.isArray(d.manches) && d.manches[sk.qNum]) {
        d.manches[sk.qNum].notePresentatore = noteText;
      }
    }

    const updated = applyGameSlotsToState(cloned, slots);
    setSetupState(updated);
    try {
      localStorage.setItem('imperio_quiz_setup_config_v1', JSON.stringify(updated));
    } catch (e) {
      console.warn('Errore salvataggio localStorage iPad:', e);
    }
  };

  const renderTeamBonuses = (teamIdx: number, isBooked: boolean) => {
    return (
      <div className="flex items-center justify-center gap-1 sm:gap-1.5 mt-1 sm:mt-1.5 flex-wrap z-20">
        {IPAD_BONUS_CONFIGS.map((bConfig, bIdx) => {
          const isAvailable = Boolean(bonuses?.[teamIdx]?.[bIdx]);
          const customIcon = setupState?.punteggi?.iconeBonus?.[bIdx];
          return (
            <div
              key={bIdx}
              title={`${bConfig.label}: ${isAvailable ? 'Disponibile' : 'Utilizzato / Non disponibile'}`}
              className={`w-6 h-6 sm:w-7 sm:h-7 md:w-8 md:h-8 rounded-lg flex items-center justify-center transition-all duration-200 border ${
                isAvailable
                  ? isBooked
                    ? 'bg-white/40 border-white text-white shadow-md scale-105'
                    : 'bg-amber-400/25 border-amber-300 text-amber-200 shadow-[0_0_10px_rgba(251,191,36,0.5)] scale-100 ring-1 ring-amber-400/50'
                  : 'bg-black/40 border-white/10 opacity-25 grayscale scale-90'
              }`}
            >
              {customIcon ? (
                <img src={assetUrl(customIcon)} alt={bConfig.label} className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-5 md:h-5 object-contain" />
              ) : (
                <span className="text-xs sm:text-sm md:text-base leading-none select-none">{bConfig.emoji}</span>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="w-full h-dvh bg-slate-950 text-white flex flex-col overflow-hidden font-sans select-none relative">
      {/* CSS per Animazione di Lampeggio Buzzer Conduttore */}
      <style>{`
        @keyframes ipad-blink {
          0%, 100% { 
            opacity: 1; 
            filter: brightness(1.35) contrast(1.1); 
            box-shadow: inset 0 0 30px rgba(255, 255, 255, 0.8), 0 0 30px rgba(255, 255, 255, 0.5);
          }
          50% { 
            opacity: 0.5; 
            filter: brightness(0.8) contrast(0.9);
            box-shadow: inset 0 0 10px rgba(0, 0, 0, 0.5);
          }
        }
        .animate-ipad-blink {
          animation: ipad-blink 0.7s infinite ease-in-out;
        }
      `}</style>

      {/* ========================================================================= */}
      {/* 1. SEZIONE SUPERIORE: Box Punteggi e Squadre (20% altezza, 100% larghezza) */}
      {/* ========================================================================= */}
      <div className="w-full h-[20%] grid grid-cols-3 border-b-2 border-slate-800 bg-slate-950 shrink-0 select-none relative z-20 overflow-hidden">
        {/* Pillola discreta con orario, ritardo scaletta e stato connessione */}
        <div className="absolute top-2 right-2 z-30 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowScalettaPopover((prev) => !prev)}
            title="Orario attuale e ritardo rispetto alla scaletta (tocca per dettagli)"
            className={`flex items-center gap-1.5 bg-black/75 backdrop-blur px-2 py-0.5 rounded-full border text-[10px] font-bold tabular-nums cursor-pointer transition-all active:scale-95 ${
              !scalettaTiming.hasScaletta
                ? 'border-white/15 text-slate-200'
                : scalettaTiming.status === 'late'
                ? 'border-red-400/60 text-red-100 shadow-[0_0_10px_rgba(239,68,68,0.35)]'
                : scalettaTiming.status === 'early'
                ? 'border-cyan-400/50 text-cyan-100'
                : 'border-emerald-400/50 text-emerald-100'
            }`}
          >
            <span className="font-mono text-white">🕒 {scalettaTiming.clockWithSecStr}</span>
            {scalettaTiming.hasScaletta && (
              <>
                <span className="text-white/30">|</span>
                <span
                  className={`font-mono font-black ${
                    scalettaTiming.status === 'late'
                      ? 'text-red-400'
                      : scalettaTiming.status === 'early'
                      ? 'text-cyan-300'
                      : 'text-emerald-400'
                  }`}
                >
                  {scalettaTiming.status === 'late'
                    ? `RIT ${scalettaTiming.deltaLabel}`
                    : scalettaTiming.status === 'early'
                    ? `ANT ${scalettaTiming.deltaLabel}`
                    : scalettaTiming.deltaLabel}
                </span>
              </>
            )}
          </button>

          <div className="pointer-events-none flex items-center gap-1.5 bg-black/60 backdrop-blur px-2 py-0.5 rounded-full border border-white/10 text-[9px] font-semibold text-slate-300">
            <span className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
            <span>{wsConnected ? 'LIVE' : 'OFFLINE'}</span>
          </div>
        </div>

        {/* Pulsante rapido Launchpad / Gioco su iPad */}
        <button
          type="button"
          onClick={() => setShowLaunchpad((prev) => !prev)}
          className={`absolute top-2 left-2 z-30 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider cursor-pointer transition-all active:scale-95 ${
            showLaunchpad
              ? 'bg-amber-500 text-black border-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.6)]'
              : 'bg-black/70 text-cyan-300 border-cyan-500/40 hover:bg-cyan-950/60'
          }`}
        >
          <span>{showLaunchpad ? '🎮 GIOCO' : '🎛️ LAUNCHPAD'}</span>
        </button>

        {/* Squadra 3 (Verde) */}
        <div 
          className={`h-full flex flex-col items-center justify-center border-r border-slate-950/40 p-1 sm:p-2 transition-all duration-300 ${
            isS3Booked 
              ? 'bg-emerald-500 text-white animate-ipad-blink z-10 border-4 border-white shadow-2xl' 
              : 'bg-emerald-950/70 text-emerald-100 hover:bg-emerald-900/80'
          }`}
        >
          <span className={`text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-widest leading-none mb-1 transition-colors ${isS3Booked ? 'text-white' : 'text-emerald-400'}`}>
            🟢 {teamNames[2] || 'SQUADRA 3'}
          </span>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl sm:text-4xl md:text-5xl font-black leading-none tabular-nums tracking-tight">
              {formatScoreNumber(scores?.[2] ?? 0)}
            </span>
            <span className={`text-xs sm:text-sm md:text-base font-black ${isS3Booked ? 'text-white' : 'text-emerald-400'}`}>PT</span>
          </div>
          {isS3Booked && (
            <span className="mt-0.5 px-2 py-0.5 rounded bg-white text-emerald-900 text-[9px] sm:text-[10px] font-black uppercase tracking-wider animate-bounce">
              Buzzer Prenotato!
            </span>
          )}
          {renderTeamBonuses(2, isS3Booked)}
        </div>

        {/* Squadra 2 (Blu) */}
        <div 
          className={`h-full flex flex-col items-center justify-center border-r border-slate-950/40 p-1 sm:p-2 transition-all duration-300 ${
            isS2Booked 
              ? 'bg-blue-500 text-white animate-ipad-blink z-10 border-4 border-white shadow-2xl' 
              : 'bg-blue-950/70 text-blue-100 hover:bg-blue-900/80'
          }`}
        >
          <span className={`text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-widest leading-none mb-1 transition-colors ${isS2Booked ? 'text-white' : 'text-blue-400'}`}>
            🔵 {teamNames[1] || 'SQUADRA 2'}
          </span>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl sm:text-4xl md:text-5xl font-black leading-none tabular-nums tracking-tight">
              {formatScoreNumber(scores?.[1] ?? 0)}
            </span>
            <span className={`text-xs sm:text-sm md:text-base font-black ${isS2Booked ? 'text-white' : 'text-blue-400'}`}>PT</span>
          </div>
          {isS2Booked && (
            <span className="mt-0.5 px-2 py-0.5 rounded bg-white text-blue-900 text-[9px] sm:text-[10px] font-black uppercase tracking-wider animate-bounce">
              Buzzer Prenotato!
            </span>
          )}
          {renderTeamBonuses(1, isS2Booked)}
        </div>

        {/* Squadra 1 (Rosso) */}
        <div 
          className={`h-full flex flex-col items-center justify-center p-1 sm:p-2 transition-all duration-300 ${
            isS1Booked 
              ? 'bg-red-500 text-white animate-ipad-blink z-10 border-4 border-white shadow-2xl' 
              : 'bg-red-950/70 text-red-100 hover:bg-red-900/80'
          }`}
        >
          <span className={`text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-widest leading-none mb-1 transition-colors ${isS1Booked ? 'text-white' : 'text-red-400'}`}>
            🔴 {teamNames[0] || 'SQUADRA 1'}
          </span>
          <div className="flex items-baseline gap-1">
            <span className="text-2xl sm:text-4xl md:text-5xl font-black leading-none tabular-nums tracking-tight">
              {formatScoreNumber(scores?.[0] ?? 0)}
            </span>
            <span className={`text-xs sm:text-sm md:text-base font-black ${isS1Booked ? 'text-white' : 'text-red-400'}`}>PT</span>
          </div>
          {isS1Booked && (
            <span className="mt-0.5 px-2 py-0.5 rounded bg-white text-red-900 text-[9px] sm:text-[10px] font-black uppercase tracking-wider animate-bounce">
              Buzzer Prenotato!
            </span>
          )}
          {renderTeamBonuses(0, isS1Booked)}
        </div>
      </div>

      {/* Popover dettagliato scaletta al tocco sulla pillola orario */}
      {showScalettaPopover && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setShowScalettaPopover(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute top-10 right-2 w-72 bg-slate-900/95 backdrop-blur-md border border-white/15 rounded-xl p-3 shadow-2xl text-xs space-y-2 z-50"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
              <span className="font-black text-amber-300 uppercase tracking-wider text-[11px]">
                📅 Stato Scaletta
              </span>
              <span className="font-mono font-bold text-white">{scalettaTiming.clockWithSecStr}</span>
            </div>

            {scalettaTiming.hasScaletta && effectiveScaletta ? (
              <div className="space-y-1.5 text-[11px]">
                {scalettaTiming.currentItem && (
                  <div className="bg-black/40 rounded-lg p-2 border border-white/10">
                    <div className="text-slate-400 text-[10px]">Passaggio attuale</div>
                    <div className="font-bold text-white truncate">
                      {scalettaTiming.currentItem.icon} {scalettaTiming.currentItem.title}
                    </div>
                    <div className="text-[10px] font-mono text-amber-300 mt-0.5">
                      Previsto: {formatClockTime(scalettaTiming.currentItem.startSec)} –{' '}
                      {formatClockTime(scalettaTiming.currentItem.endSec)}
                    </div>
                    {scalettaTiming.currentItem.note && (
                      <div className="mt-1.5 pt-1.5 border-t border-white/10 text-[10.5px] text-indigo-200 whitespace-pre-wrap leading-relaxed">
                        📝 {scalettaTiming.currentItem.note}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between bg-black/30 rounded-lg px-2.5 py-1.5 border border-white/5">
                  <span className="text-slate-400">Scostamento</span>
                  <span
                    className={`font-mono font-black ${
                      scalettaTiming.status === 'late'
                        ? 'text-red-400'
                        : scalettaTiming.status === 'early'
                        ? 'text-cyan-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    {scalettaTiming.status === 'late'
                      ? `${scalettaTiming.deltaLabel} in ritardo`
                      : scalettaTiming.status === 'early'
                      ? `${scalettaTiming.deltaLabel} in anticipo`
                      : 'In orario'}
                  </span>
                </div>

                <div className="flex items-center justify-between bg-black/30 rounded-lg px-2.5 py-1.5 border border-white/5">
                  <span className="text-slate-400">Fine stimata</span>
                  <span className="font-mono font-bold text-white">
                    {formatClockTime(scalettaTiming.projectedEndSec)}{' '}
                    <span className="text-slate-400 font-normal">
                      (prev. {formatClockTime(effectiveScaletta.endSec)})
                    </span>
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-slate-400 leading-relaxed">
                Nessuna scaletta salvata. Genera e salva la scaletta nel Setup (Pagina 0) per vedere il ritardo in tempo reale.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. SEZIONE CENTRALE: Grafica del Gioco con Soluzioni (60% altezza)         */}
      {/* ========================================================================= */}
      <div className="w-full h-[60%] overflow-hidden relative bg-black flex flex-col items-center justify-center p-1 sm:p-2 shrink-0 touch-pan-y">
        {mainContent}
      </div>

      {/* ========================================================================= */}
      {/* 3. SEZIONE INFERIORE: Note del Presentatore (20% altezza)                   */}
      {/* ========================================================================= */}
      <div className="w-full h-[20%] border-t-2 border-slate-800 bg-[#141418] px-3 py-2 shrink-0 flex flex-col overflow-y-auto select-text touch-pan-y">
        <div className="flex items-center justify-between text-[11px] font-bold text-amber-400 mb-1.5 shrink-0">
          <span className="flex items-center gap-1.5">
            <span>📝 NOTE PRESENTATORE</span>
            <span className="text-[10px] text-slate-400 font-normal">({noteContext.label})</span>
          </span>
          <span className="text-[9px] text-slate-500 font-mono">
            {isEditingNote ? '✎ In modifica...' : 'Tocca per modificare'}
          </span>
        </div>
        <textarea
          value={noteText}
          onChange={(e) => {
            setNoteText(e.target.value);
            setIsEditingNote(true);
          }}
          onBlur={handleNoteSave}
          placeholder="Nessuna nota per questa manche. Tocca qui per inserire o modificare appunti per il conduttore..."
          className="w-full flex-1 min-h-[50px] bg-black/40 border border-white/10 rounded px-2.5 py-1.5 text-xs text-amber-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/80 resize-none font-sans leading-relaxed"
        />
      </div>
    </div>
  );
}

export default function IpadView() {
  return (
    <IpadErrorBoundary>
      <ScoreProvider>
        <IpadContent />
      </ScoreProvider>
    </IpadErrorBoundary>
  );
}
