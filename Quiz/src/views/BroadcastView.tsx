import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScoreProvider, useScores } from '../context/ScoreContext';
import { useSyncedState } from '../hooks/useSyncedState';
import { useBuzzerActive } from '../hooks/useBuzzerActive';
import { loadSetupStateDb } from '../lib/quizDb';
import { formatScoreNumber } from '../lib/formatUtils';
import { getPasswordBox3StarterIdx, getPasswordTurnSequence } from '../lib/passwordUtils';
import { resolveGameSlots, getModuleMeta } from '../lib/gameRegistry';
import SlideCanvas from '../components/SlideCanvas';
import BroadcastScoreBar, { type BroadcastTeamStatus } from '../components/BroadcastScoreBar';
import BroadcastSidebar from '../components/BroadcastSidebar';
import {
  BROADCAST_BONUS_META,
  BROADCAST_CANVAS,
  CAM_SCENE_RECTS,
  LAYOUT_B_RECTS,
  getBroadcastTeamVisuals,
  type BroadcastFeedEvent,
} from '../lib/broadcastLayout';
import type { Slide } from '../App';

interface BroadcastViewProps {
  /** 'hud' = trasparente sulle aree video (per OBS sul Mac); 'full' = include anche SlideCanvas */
  variant: 'hud' | 'full';
}

const BOX0_STAGE_LABELS: Record<number, { title: string; subtitle: string }> = {
  1: { title: 'Scenetta di Apertura', subtitle: 'Introduzione della Serata' },
  2: { title: 'Video Pre-Sigla', subtitle: 'Riscaldamento' },
  3: { title: 'Sigla Ufficiale', subtitle: 'Apertura Torneo' },
  4: { title: 'Presentazione Squadre', subtitle: 'Ingresso Contendenti' },
  5: { title: 'Prova Pulsantiera', subtitle: 'Test Reattività Buzzer' },
  6: { title: 'Regolamento Generale', subtitle: 'Spiegazione delle Fasi' },
  7: { title: 'Mille e una Nadia', subtitle: 'Il Jolly del Sultano' },
};

function isSyncKey(key: string): boolean {
  return (
    key.startsWith('password_') ||
    key.startsWith('playstate_') ||
    key === 'imperio_quiz_scores' ||
    key === 'imperio_quiz_setup_config_v1'
  );
}

function BroadcastContent({ variant }: BroadcastViewProps) {
  const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const sceneMode = urlParams.get('scene') === 'cam' ? 'cam' : 'quiz';
  const isPreview = urlParams.get('preview') === '1';
  const useChromaKey = urlParams.get('chroma') === '1';

  const { scores, bonuses } = useScores();
  const isBuzzerActive = useBuzzerActive();

  const [setup, setSetup] = useState<any>(() => {
    try {
      const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [activeSlide, setActiveSlide] = useState<Slide | null>(null);
  const [nadiaSetup, setNadiaSetup] = useState<any>(null);
  const [maxSetup, setMaxSetup] = useState<any>(null);
  const [isConnected, setIsConnected] = useState<boolean>(() => (window as any).electron !== undefined);
  const [scale, setScale] = useState<number>(1);
  const [feedEvents, setFeedEvents] = useState<BroadcastFeedEvent[]>([]);

  // Stati di gioco sincronizzati (stesse chiavi di ClassificaGenerale_Board e IpadView)
  const [activeBox] = useSyncedState<number>('playstate_active_box', 0);
  const [activeQuestion] = useSyncedState<number>('playstate_active_question', 1);
  const [activePhraseIndex] = useSyncedState<number>('playstate_gioco_frase_tempo_index', 0);
  const [box2ActiveTeamIdx] = useSyncedState<number | null>('playstate_box2_active_team_idx', null);

  const resolvedSlots = useMemo(() => (setup ? resolveGameSlots(setup) : []), [setup]);
  const activeSlot = activeBox >= 1 ? resolvedSlots[activeBox - 1] || null : null;
  const activeModule = activeSlot?.moduleType || null;

  const buzzerSlideId =
    activeSlide?.id ||
    (activeModule === 'nessuno' || activeModule === 'custom_quiz'
      ? `box${activeBox}_q${activeQuestion}`
      : '');
  const [box1BookedTeam] = useSyncedState<number | null>(`playstate_${buzzerSlideId}_booked_team`, null);
  const [box1AssignedTeam] = useSyncedState<number | null>(`playstate_${buzzerSlideId}_assigned_team`, null);
  const [box1ExcludedTeams] = useSyncedState<number[]>(`playstate_${buzzerSlideId}_excluded_teams`, []);

  const [finaleBookedTeam] = useSyncedState<number | null>('playstate_finale_squadre_booked_team', null);

  const [nadiaActive] = useSyncedState<boolean>('playstate_nadia_active', false);
  const [nadiaBookedTeam] = useSyncedState<number | null>('playstate_nadia_booked_team', null);
  const [nadiaExcludedTeams] = useSyncedState<number[]>('playstate_nadia_excluded_teams', []);
  const [nadiaAssignedTeam] = useSyncedState<number | null>('playstate_nadia_assigned_team', null);
  const [syncedTeamNames] = useSyncedState<string[] | null>('playstate_team_names', null);

  // Stato turno Box 3 (Password) letto da localStorage reattivamente
  const [passwordActiveTeamIdx, setPasswordActiveTeamIdx] = useState<number | null>(null);

  // Imposta sfondo trasparente per OBS Browser Source
  useEffect(() => {
    const transparent = !isPreview;
    const prevHtmlBg = document.documentElement.style.background;
    const prevBodyBg = document.body.style.background;
    const rootEl = document.getElementById('root');
    const prevRootBg = rootEl?.style.background || '';

    if (transparent) {
      document.documentElement.style.background = 'transparent';
      document.body.style.background = 'transparent';
      if (rootEl) rootEl.style.background = 'transparent';
    } else {
      document.documentElement.style.background = '#09090b';
      document.body.style.background = '#09090b';
      if (rootEl) rootEl.style.background = '#09090b';
    }

    return () => {
      document.documentElement.style.background = prevHtmlBg;
      document.body.style.background = prevBodyBg;
      if (rootEl) rootEl.style.background = prevRootBg;
    };
  }, [isPreview]);

  // Calcolo scala 1920x1080 adattivo (1:1 esatto in OBS 1920x1080, fit in anteprima)
  useEffect(() => {
    const updateScale = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (!vw || !vh) return;
      const nextScale = Math.min(vw / BROADCAST_CANVAS.width, vh / BROADCAST_CANVAS.height);
      setScale(nextScale);
    };
    updateScale();
    window.addEventListener('resize', updateScale);
    const unsubscribeViewport = (window as any).electron?.onViewportChanged?.(updateScale);
    return () => {
      window.removeEventListener('resize', updateScale);
      if (unsubscribeViewport) unsubscribeViewport();
    };
  }, []);

  // Caricamento configurazione setup + listener aggiornamenti
  useEffect(() => {
    let cancelled = false;
    async function hydrateSetup() {
      try {
        const fromDb = await loadSetupStateDb();
        if (!cancelled && fromDb) {
          setSetup(fromDb);
          if (fromDb.nadia) setNadiaSetup(fromDb.nadia);
          return;
        }
      } catch {}

      try {
        const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
        if (!cancelled && saved) {
          const parsed = JSON.parse(saved);
          setSetup(parsed);
          if (parsed.nadia) setNadiaSetup(parsed.nadia);
        }
      } catch {}
    }

    hydrateSetup();

    const handleSetupStorage = (e: any) => {
      const key = e.key || (e.detail && e.detail.key);
      if (!key || key === 'all' || key === 'imperio_quiz_setup_config_v1') {
        try {
          const saved = localStorage.getItem('imperio_quiz_setup_config_v1');
          if (saved) {
            const parsed = JSON.parse(saved);
            setSetup(parsed);
            if (parsed.nadia) setNadiaSetup(parsed.nadia);
          }
        } catch {}
      }
    };

    window.addEventListener('storage', handleSetupStorage);
    window.addEventListener('local-storage-update', handleSetupStorage);
    return () => {
      cancelled = true;
      window.removeEventListener('storage', handleSetupStorage);
      window.removeEventListener('local-storage-update', handleSetupStorage);
    };
  }, []);

  // Sincronizzazione in modalità Electron (finestra anteprima) oppure WebSocket Read-Only (OBS Browser Source)
  useEffect(() => {
    const electron = (window as any).electron;
    if (electron) {
      setIsConnected(true);
      const unsubscribe = electron.onStateUpdate(
        (state: { activeSlide?: Slide | null; setupStateUpdate?: any; nadiaSetup?: any; maxSetup?: any }) => {
          if (state.activeSlide !== undefined) {
            setActiveSlide(state.activeSlide);
          }
          if (state.setupStateUpdate) {
            setSetup(state.setupStateUpdate);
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
        }
      );
      return unsubscribe;
    }

    // Modalità Browser / OBS Browser Source: bootstrap HTTP + WebSocket READ-ONLY
    const wsPort =
      window.location.port === '5173' || !window.location.port ? '3001' : window.location.port;
    const httpOrigin =
      window.location.port === '5173'
        ? `http://${window.location.hostname}:3001`
        : window.location.origin;

    let deviceId = '';
    try {
      deviceId = sessionStorage.getItem('imperio_broadcast_id') || '';
      if (!deviceId) {
        deviceId = 'broadcast_' + Math.random().toString(36).slice(2, 10);
        sessionStorage.setItem('imperio_broadcast_id', deviceId);
      }
    } catch {
      deviceId = 'broadcast_' + Math.random().toString(36).slice(2, 10);
    }

    const applyRemoteKey = (key: string, value: string | null | undefined) => {
      if (!isSyncKey(key)) return;
      try {
        if (value === null || value === undefined) {
          Storage.prototype.removeItem.call(localStorage, key);
        } else {
          Storage.prototype.setItem.call(localStorage, key, String(value));
        }
      } catch {}

      try {
        window.dispatchEvent(
          new StorageEvent('storage', {
            key,
            newValue: value === undefined ? null : value,
            storageArea: localStorage,
          })
        );
      } catch {}

      window.dispatchEvent(
        new CustomEvent('local-storage-update', {
          detail: { key, value },
        })
      );
    };

    const applyBulkState = (payload: any) => {
      if (!payload) return;
      if (payload.activeSlide !== undefined) setActiveSlide(payload.activeSlide);
      if (payload.setupConfig) setSetup(payload.setupConfig);
      if (payload.setupStateUpdate) setSetup(payload.setupStateUpdate);
      if (payload.nadiaSetup) setNadiaSetup(payload.nadiaSetup);
      if (payload.maxSetup) setMaxSetup(payload.maxSetup);
      else if (payload.setupConfig?.max) setMaxSetup(payload.setupConfig.max);
      else if (payload.setupStateUpdate?.max) setMaxSetup(payload.setupStateUpdate.max);

      if (payload.localStorage && typeof payload.localStorage === 'object') {
        Object.entries(payload.localStorage).forEach(([k, v]) => {
          applyRemoteKey(k, v as string | null);
        });
        window.dispatchEvent(new CustomEvent('local-storage-update', { detail: { key: 'all' } }));
      }
    };

    // 1. Bootstrap iniziale HTTP immediato
    fetch(`${httpOrigin}/api/broadcast-bootstrap`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) applyBulkState(data);
      })
      .catch(() => {});

    // 2. WebSocket live con riconnessione automatica
    const socketUrl = `ws://${window.location.hostname}:${wsPort}/ws?deviceId=${encodeURIComponent(
      deviceId
    )}&role=broadcast`;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      try {
        ws = new WebSocket(socketUrl);
      } catch {
        setIsConnected(false);
        reconnectTimer = setTimeout(connect, 2000);
        return;
      }

      ws.onopen = () => {
        setIsConnected(true);
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'request-state' }));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'init-state' || msg.type === 'state-update') {
            applyBulkState(msg.data);
          } else if (msg.type === 'local-storage-update' && msg.data?.key) {
            applyRemoteKey(msg.data.key, msg.data.value);
          }
        } catch (err) {
          console.error('[BroadcastView] Errore parsing messaggio WS:', err);
        }
      };

      ws.onclose = () => {
        setIsConnected(false);
        if (!disposed) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };

      ws.onerror = () => {
        setIsConnected(false);
        try {
          ws?.close();
        } catch {}
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        ws?.close();
      } catch {}
    };
  }, []);

  // Aggiorna la squadra di turno per slot Password
  useEffect(() => {
    const readPasswordTurn = () => {
      if (activeModule !== 'password') {
        setPasswordActiveTeamIdx(null);
        return;
      }
      const mancheStored = localStorage.getItem('password_current_manche');
      const mancheIdx =
        mancheStored && mancheStored !== 'null'
          ? parseInt(mancheStored, 10)
          : Math.max(0, activeQuestion - 1);
      const val =
        localStorage.getItem(`password_current_team_m${mancheIdx}`) ||
        localStorage.getItem('password_current_team');
      if (val && val !== 'null') {
        const parsed = parseInt(val, 10);
        if (!Number.isNaN(parsed)) {
          setPasswordActiveTeamIdx(parsed);
          return;
        }
      }
      const starterIdx = getPasswordBox3StarterIdx(scores);
      setPasswordActiveTeamIdx(getPasswordTurnSequence(mancheIdx, starterIdx)[0]);
    };

    readPasswordTurn();
    window.addEventListener('storage', readPasswordTurn);
    window.addEventListener('local-storage-update', readPasswordTurn);
    return () => {
      window.removeEventListener('storage', readPasswordTurn);
      window.removeEventListener('local-storage-update', readPasswordTurn);
    };
  }, [activeModule, activeQuestion, scores]);

  const teamNames =
    (Array.isArray(syncedTeamNames) && syncedTeamNames.length === 3 ? syncedTeamNames : null) ||
    setup?.punteggi?.nomiSquadre ||
    ['SQUADRA 1', 'SQUADRA 2', 'SQUADRA 3'];
  const customBonusIcons: string[] | undefined = setup?.punteggi?.iconeBonus;
  const teams = useMemo(() => getBroadcastTeamVisuals(teamNames), [teamNames]);

  // Registra cronologia eventi live (punti e bonus assegnati durante la serata)
  const hasHydratedFeedRef = useRef(false);
  const prevScoresRef = useRef<number[]>([...scores]);
  const prevBonusesRef = useRef<boolean[][]>(bonuses.map((r) => [...r]));

  useEffect(() => {
    // Attende un breve istante dal montaggio iniziale prima di registrare diff,
    // così la sincronizzazione iniziale WS non genera eventi fittizi.
    const t = setTimeout(() => {
      prevScoresRef.current = [...scores];
      prevBonusesRef.current = bonuses.map((r) => [...r]);
      hasHydratedFeedRef.current = true;
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hasHydratedFeedRef.current) {
      prevScoresRef.current = [...scores];
      prevBonusesRef.current = bonuses.map((r) => [...r]);
      return;
    }

    const prevScores = prevScoresRef.current;
    const prevBonuses = prevBonusesRef.current;
    const allZeroNow = scores.every((s) => s === 0) && bonuses.every((r) => r.every((b) => !b));
    const hadAnyBefore = prevScores.some((s) => s !== 0) || prevBonuses.some((r) => r.some(Boolean));

    prevScoresRef.current = [...scores];
    prevBonusesRef.current = bonuses.map((r) => [...r]);

    if (allZeroNow && hadAnyBefore) {
      setFeedEvents([]);
      return;
    }

    const newEvents: BroadcastFeedEvent[] = [];
    const now = Date.now();

    for (let i = 0; i < 3; i++) {
      const delta = (scores[i] || 0) - (prevScores[i] || 0);
      if (delta !== 0) {
        newEvents.push({
          id: `score_${now}_${i}_${delta}`,
          teamIndex: i,
          teamName: teams[i]?.name || `SQUADRA ${i + 1}`,
          kind: delta > 0 ? 'score_up' : 'score_down',
          label:
            delta > 0
              ? `+${formatScoreNumber(delta)} PT`
              : `-${formatScoreNumber(Math.abs(delta))} PT`,
          timestamp: now,
        });
      }

      for (let b = 0; b < 4; b++) {
        const wasOn = Boolean(prevBonuses[i]?.[b]);
        const isOn = Boolean(bonuses[i]?.[b]);
        if (wasOn !== isOn) {
          const meta = BROADCAST_BONUS_META[b];
          newEvents.push({
            id: `bonus_${now}_${i}_${b}_${isOn ? 'on' : 'off'}`,
            teamIndex: i,
            teamName: teams[i]?.name || `SQUADRA ${i + 1}`,
            kind: isOn ? 'bonus_gain' : 'bonus_use',
            label: isOn ? `${meta.emoji} ${meta.shortLabel}` : `${meta.emoji} USATO`,
            timestamp: now,
          });
        }
      }
    }

    if (newEvents.length > 0) {
      setFeedEvents((curr) => [...newEvents, ...curr].slice(0, 12));
    }
  }, [scores, bonuses, teams]);

  // Stato prenotazione / turno per ciascuna delle 3 squadre
  const teamStatuses: BroadcastTeamStatus[] = useMemo(() => {
    const isBuzzerModule = activeModule === 'nessuno' || activeModule === 'custom_quiz';
    return [0, 1, 2].map((i) => {
      const teamNum = i + 1;
      const isNadiaBooked = nadiaActive && nadiaBookedTeam !== null && nadiaBookedTeam - 1 === i;
      const isNadiaExcluded = nadiaActive && (nadiaExcludedTeams || []).includes(teamNum);
      const isNadiaWinner = nadiaActive && nadiaAssignedTeam !== null && nadiaAssignedTeam - 1 === i;

      const isBox1Booked = !nadiaActive && isBuzzerModule && box1BookedTeam !== null && box1BookedTeam - 1 === i;
      const isBox1Excluded = !nadiaActive && isBuzzerModule && (box1ExcludedTeams || []).includes(teamNum);
      const isBox1Winner = !nadiaActive && isBuzzerModule && box1AssignedTeam !== null && box1AssignedTeam - 1 === i;

      const isBox2Turn = !nadiaActive && activeModule === 'classifiche' && activeQuestion >= 1 && box2ActiveTeamIdx === i;
      const isBox3Turn = !nadiaActive && activeModule === 'password' && activeQuestion >= 1 && passwordActiveTeamIdx === i;
      const isBox5Booked =
        !nadiaActive && activeModule === 'finale_squadre' && activeQuestion === 1 && finaleBookedTeam !== null && finaleBookedTeam - 1 === i;

      const isBooked = isNadiaBooked || isBox1Booked || isBox5Booked;
      const isTurn = isBox2Turn || isBox3Turn;

      return {
        isHighlighted: isBooked || isTurn,
        highlightLabel: isBooked ? 'Prenotata' : isTurn ? 'Di Turno' : undefined,
        isWinner: isNadiaWinner || isBox1Winner,
        isExcluded: isNadiaExcluded || isBox1Excluded,
      };
    });
  }, [
    nadiaActive,
    nadiaBookedTeam,
    nadiaExcludedTeams,
    nadiaAssignedTeam,
    activeModule,
    activeQuestion,
    box1BookedTeam,
    box1ExcludedTeams,
    box1AssignedTeam,
    box2ActiveTeamIdx,
    passwordActiveTeamIdx,
    finaleBookedTeam,
  ]);

  const highlightedTeamIdx = useMemo(() => {
    const idx = teamStatuses.findIndex((s) => s.isHighlighted);
    return idx >= 0 ? idx : null;
  }, [teamStatuses]);

  const highlightLabel =
    highlightedTeamIdx !== null
      ? teamStatuses[highlightedTeamIdx].highlightLabel === 'Di Turno'
        ? 'Squadra di Turno'
        : 'Squadra Prenotata'
      : '';

  // Calcolo metadati fase/gioco corrente per la sidebar destra
  const { tournamentTitle, phaseBadge, gameTitle, questionLabel } = useMemo(() => {
    const tTitle = setup?.box0?.scenetta?.titolo || 'IMPERIO VIII';

    if (nadiaActive) {
      return {
        tournamentTitle: tTitle,
        phaseBadge: 'MILLE E UNA NADIA',
        gameTitle: 'Il Jolly del Sultano',
        questionLabel: 'Risposta Esatta • +1.000 PT',
      };
    }

    if (activeBox === 0) {
      const stage = BOX0_STAGE_LABELS[activeQuestion] || {
        title: 'Fase Introduttiva',
        subtitle: `Momento ${activeQuestion}`,
      };
      return {
        tournamentTitle: tTitle,
        phaseBadge: 'FASE INTRO',
        gameTitle: stage.title,
        questionLabel: stage.subtitle,
      };
    }

    const meta = activeSlot ? getModuleMeta(activeSlot.moduleType) : null;
    const gTitle = activeSlot?.titolo || meta?.name || `Gioco ${activeBox}`;
    let qLabel = `Domanda ${activeQuestion}`;

    if (activeQuestion === 0) {
      qLabel = "Mappa dell'Isola & Regole";
    } else if (activeModule === 'password') {
      qLabel = `Manche ${activeQuestion} di 3`;
    } else if (activeModule === 'frase_tempo') {
      qLabel = `Frase ${activePhraseIndex + 1}`;
    } else if (activeModule === 'cruciverba') {
      qLabel = `Cruciverba Livello ${activeQuestion}`;
    } else if (activeModule === 'finale_squadre') {
      qLabel = activeQuestion === 2 ? 'Titoli di Coda' : 'Scontro Finale — Bonus Attivi';
    }

    return {
      tournamentTitle: tTitle,
      phaseBadge: `BOX ${activeBox}`,
      gameTitle: gTitle,
      questionLabel: qLabel,
    };
  }, [setup, nadiaActive, activeBox, activeSlot, activeModule, activeQuestion, activePhraseIndex]);

  const stageTransformStyle: React.CSSProperties = {
    width: BROADCAST_CANVAS.width,
    height: BROADCAST_CANVAS.height,
    transform: `scale(${scale})`,
    transformOrigin: 'center center',
  };

  // Scala matematica esatta per il riquadro 1504x846 (evita il doppio scaling di StageViewport)
  const presentationScale = LAYOUT_B_RECTS.presentation.w / BROADCAST_CANVAS.width;

  return (
    <div
      className={`fixed inset-0 flex items-center justify-center overflow-hidden ${
        isPreview ? 'bg-[#09090b]' : 'bg-transparent'
      }`}
    >
      <div
        className={`relative shrink-0 overflow-hidden ${
          isPreview
            ? 'shadow-[0_24px_80px_rgba(0,0,0,0.85)] ring-1 ring-white/15 bg-zinc-950'
            : 'bg-transparent'
        }`}
        style={stageTransformStyle}
      >
        {sceneMode === 'cam' ? (
          /* ================================================================
             SCENA 2 OBS — SOLO GOPRO A TUTTO SCHERMO + BARRA PUNTEGGI SOPRA
             ================================================================ */
          <>
            <BroadcastScoreBar
              scores={scores}
              bonuses={bonuses}
              teams={teams}
              teamStatuses={teamStatuses}
              customBonusIcons={customBonusIcons}
              compact
              className="z-30"
              style={{
                position: 'absolute',
                left: CAM_SCENE_RECTS.scoreBar.x,
                top: CAM_SCENE_RECTS.scoreBar.y,
                width: CAM_SCENE_RECTS.scoreBar.w,
                height: CAM_SCENE_RECTS.scoreBar.h,
              }}
            />

            {isPreview && (
              <div
                className="absolute flex flex-col items-center justify-center border border-dashed border-emerald-400/40 bg-emerald-950/15"
                style={{
                  left: 0,
                  top: CAM_SCENE_RECTS.scoreBar.h,
                  width: BROADCAST_CANVAS.width,
                  height: BROADCAST_CANVAS.height - CAM_SCENE_RECTS.scoreBar.h,
                }}
              >
                <span className="px-4 py-1.5 rounded-full bg-black/70 border border-emerald-400/40 text-emerald-300 text-sm font-black uppercase tracking-widest">
                  Area Trasparente OBS — GoPro a Tutto Schermo (1920 × 1080)
                </span>
              </div>
            )}
          </>
        ) : (
          /* ================================================================
             SCENA 1 OBS — LAYOUT B (L-FRAME 1920×1080, 16:9 PERFETTO)
             ================================================================ */
          <>
            {/* 1. BARRA PUNTEGGI + BONUS (Top-Left: 0, 0, 1504×234) */}
            <BroadcastScoreBar
              scores={scores}
              bonuses={bonuses}
              teams={teams}
              teamStatuses={teamStatuses}
              customBonusIcons={customBonusIcons}
              className="z-30"
              style={{
                position: 'absolute',
                left: LAYOUT_B_RECTS.scoreBar.x,
                top: LAYOUT_B_RECTS.scoreBar.y,
                width: LAYOUT_B_RECTS.scoreBar.w,
                height: LAYOUT_B_RECTS.scoreBar.h,
              }}
            />

            {/* 2. CORNICE SLOT GOPRO (Top-Right: 1504, 0, 416×234 — 16:9 esatto) */}
            <div
              className="z-30 pointer-events-none"
              style={{
                position: 'absolute',
                left: LAYOUT_B_RECTS.gopro.x,
                top: LAYOUT_B_RECTS.gopro.y,
                width: LAYOUT_B_RECTS.gopro.w,
                height: LAYOUT_B_RECTS.gopro.h,
                backgroundColor: useChromaKey
                  ? '#00FF00'
                  : isPreview
                  ? 'rgba(16, 185, 129, 0.12)'
                  : 'transparent',
              }}
            >
              {/* Cornice Broadcast sottile attorno alla GoPro (non copre la scena) */}
              <div className="absolute inset-0 border-l-2 border-b-2 border-amber-300/65 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]" />

              {/* Micro-badge "LIVE" discreto nell'angolo in alto a destra */}
              <div className="absolute top-2.5 right-3 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/65 backdrop-blur-sm border border-white/15">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.95)]" />
                <span className="text-[10px] font-black uppercase tracking-widest text-white/90">
                  PALCO
                </span>
              </div>

              {isPreview && !useChromaKey && (
                <div className="w-full h-full flex flex-col items-center justify-center text-center px-4">
                  <span className="text-xs font-black uppercase tracking-widest text-emerald-300">
                    Slot GoPro Live (Trasparente in OBS)
                  </span>
                  <span className="mt-1 text-[11px] font-mono text-zinc-400">
                    X: {LAYOUT_B_RECTS.gopro.x} · Y: {LAYOUT_B_RECTS.gopro.y} · {LAYOUT_B_RECTS.gopro.w}×{LAYOUT_B_RECTS.gopro.h}
                  </span>
                </div>
              )}
            </div>

            {/* 3. AREA PRESENTAZIONE QUIZ (Bottom-Left: 0, 234, 1504×846 — 16:9 esatto) */}
            <div
              className="z-10 overflow-hidden"
              style={{
                position: 'absolute',
                left: LAYOUT_B_RECTS.presentation.x,
                top: LAYOUT_B_RECTS.presentation.y,
                width: LAYOUT_B_RECTS.presentation.w,
                height: LAYOUT_B_RECTS.presentation.h,
                backgroundColor:
                  variant === 'full'
                    ? '#000000'
                    : isPreview
                    ? 'rgba(24, 24, 27, 0.85)'
                    : 'transparent',
              }}
            >
              {variant === 'full' ? (
                activeSlide ? (
                  <div
                    className="pointer-events-none"
                    style={{
                      width: BROADCAST_CANVAS.width,
                      height: BROADCAST_CANVAS.height,
                      transform: `scale(${presentationScale})`,
                      transformOrigin: 'top left',
                    }}
                  >
                    <SlideCanvas
                      nadiaSetup={nadiaSetup}
                      maxSetup={maxSetup}
                      teamNames={teamNames}
                      slide={
                        activeSlide.type === 'password_prescelti'
                          ? { ...activeSlide, type: 'password_squadre' }
                          : activeSlide
                      }
                      interactive
                      viewportMode="none"
                    />
                  </div>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-zinc-400 gap-2">
                    <span className="text-xl font-black uppercase tracking-widest text-zinc-300">
                      Presentazione Quiz
                    </span>
                    <span className="text-sm font-medium text-zinc-500">
                      In attesa della slide attiva dal Relatore...
                    </span>
                  </div>
                )
              ) : isPreview ? (
                <div className="w-full h-full flex flex-col items-center justify-center border border-dashed border-amber-300/35 text-center px-8">
                  <span className="text-2xl font-black uppercase tracking-widest text-amber-200/90">
                    Area Trasparente OBS — Presentazione Quiz
                  </span>
                  <span className="mt-2 text-sm font-mono text-zinc-400">
                    Sotto questo spazio in OBS posiziona la finestra &quot;IMPERIO - Giochi&quot; a X: 0 · Y: 234 · 1504×846
                  </span>
                </div>
              ) : null}
            </div>

            {/* 4. COLONNA INFO LIVE DESTRA (Bottom-Right: 1504, 234, 416×846) */}
            <BroadcastSidebar
              tournamentTitle={tournamentTitle}
              phaseBadge={phaseBadge}
              gameTitle={gameTitle}
              questionLabel={questionLabel}
              scores={scores}
              bonuses={bonuses}
              teams={teams}
              highlightedTeamIdx={highlightedTeamIdx}
              highlightLabel={highlightLabel}
              isNadiaActive={nadiaActive}
              isBuzzerActive={isBuzzerActive}
              feedEvents={feedEvents}
              isConnected={isConnected}
              className="z-20"
              style={{
                position: 'absolute',
                left: LAYOUT_B_RECTS.sidebar.x,
                top: LAYOUT_B_RECTS.sidebar.y,
                width: LAYOUT_B_RECTS.sidebar.w,
                height: LAYOUT_B_RECTS.sidebar.h,
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}

export default function BroadcastView({ variant }: BroadcastViewProps) {
  return (
    <ScoreProvider>
      <BroadcastContent variant={variant} />
    </ScoreProvider>
  );
}
