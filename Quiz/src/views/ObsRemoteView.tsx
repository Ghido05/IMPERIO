import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_OBS_STATE,
  formatObsDuration,
  type ObsState,
} from '../lib/obsTypes';

type RefreshIntervalMs = 500 | 1000 | 2000 | 0;

export default function ObsRemoteView() {
  const [obsState, setObsState] = useState<ObsState>(INITIAL_OBS_STATE);
  const [wsConnected, setWsConnected] = useState(false);
  const [previewSrc, setPreviewSrc] = useState<string>('');
  const [previewError, setPreviewError] = useState<string>('');
  const [lastFrameAt, setLastFrameAt] = useState<number>(0);
  const [refreshMs, setRefreshMs] = useState<RefreshIntervalMs>(1000);
  const [switchingScene, setSwitchingScene] = useState<string | null>(null);
  const [recordBusy, setRecordBusy] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [actionError, setActionError] = useState<string>('');
  const [liveDurationMs, setLiveDurationMs] = useState<number>(0);

  const confirmStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const durationAnchorRef = useRef<{ baseMs: number; at: number }>({ baseMs: 0, at: Date.now() });

  const httpOrigin = useMemo(() => {
    if (window.location.port === '5173') {
      return `http://${window.location.hostname}:3001`;
    }
    return window.location.origin;
  }, []);

  // Sincronizza l'ancora del timer registrazione
  useEffect(() => {
    durationAnchorRef.current = {
      baseMs: obsState.recordingDurationMs || 0,
      at: Date.now(),
    };
    setLiveDurationMs(obsState.recordingDurationMs || 0);
  }, [obsState.recordingDurationMs, obsState.recording, obsState.recordingPaused]);

  // Ticker locale fluido ogni secondo mentre OBS sta registrando
  useEffect(() => {
    if (!obsState.connected || !obsState.recording || obsState.recordingPaused) return;
    const id = setInterval(() => {
      const { baseMs, at } = durationAnchorRef.current;
      setLiveDurationMs(baseMs + (Date.now() - at));
    }, 1000);
    return () => clearInterval(id);
  }, [obsState.connected, obsState.recording, obsState.recordingPaused]);

  // Connessione al server locale di IMPERIO (HTTP stato iniziale + WebSocket live)
  useEffect(() => {
    let disposed = false;

    const loadInitialState = () => {
      fetch(`${httpOrigin}/api/obs/state`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!disposed && data) {
            setObsState((prev) => ({ ...prev, ...data }));
          }
        })
        .catch(() => {});
    };

    loadInitialState();

    const wsPort =
      window.location.port === '5173' || !window.location.port ? '3001' : window.location.port;

    let deviceId = '';
    try {
      deviceId = sessionStorage.getItem('imperio_obs_remote_id') || '';
      if (!deviceId) {
        deviceId = 'obs_remote_' + Math.random().toString(36).slice(2, 10);
        sessionStorage.setItem('imperio_obs_remote_id', deviceId);
      }
    } catch {
      deviceId = 'obs_remote_' + Math.random().toString(36).slice(2, 10);
    }

    const socketUrl = `ws://${window.location.hostname}:${wsPort}/ws?deviceId=${encodeURIComponent(
      deviceId
    )}&role=obs-remote`;

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (disposed) return;
      try {
        ws = new WebSocket(socketUrl);
      } catch {
        setWsConnected(false);
        reconnectTimer = setTimeout(connect, 2500);
        return;
      }

      ws.onopen = () => {
        setWsConnected(true);
        loadInitialState();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'init-state' && msg.data?.obsState) {
            setObsState((prev) => ({ ...prev, ...msg.data.obsState }));
          } else if (msg.type === 'obs-state-update' && msg.data) {
            setObsState((prev) => ({ ...prev, ...msg.data }));
          }
        } catch {}
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!disposed) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };

      ws.onerror = () => {
        setWsConnected(false);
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
  }, [httpOrigin]);

  const fetchSnapshot = useCallback(async () => {
    try {
      const res = await fetch(`${httpOrigin}/api/obs/screenshot?w=768&h=432&q=62&t=${Date.now()}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data?.ok && data.imageData) {
        setPreviewSrc(data.imageData);
        setPreviewError('');
        setLastFrameAt(Date.now());
      } else {
        setPreviewError(data?.error || 'Anteprima non disponibile');
      }
    } catch {
      setPreviewError('Mac / IMPERIO non raggiungibile sulla rete locale');
    }
  }, [httpOrigin]);

  // Polling sequenziale pulito dell'anteprima OBS (solo quando connesso e non in pausa)
  useEffect(() => {
    if (!obsState.connected || refreshMs === 0) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const loop = async () => {
      if (cancelled) return;
      if (document.visibilityState === 'visible') {
        await fetchSnapshot();
      }
      if (!cancelled) {
        timer = setTimeout(loop, refreshMs);
      }
    };

    loop();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [obsState.connected, obsState.currentScene, refreshMs, fetchSnapshot]);

  useEffect(() => {
    return () => {
      if (confirmStopTimerRef.current) clearTimeout(confirmStopTimerRef.current);
    };
  }, []);

  const handleSelectScene = async (sceneName: string) => {
    if (!obsState.connected || switchingScene) return;
    setActionError('');
    setSwitchingScene(sceneName);
    try {
      const res = await fetch(`${httpOrigin}/api/obs/scene`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sceneName }),
      });
      const data = await res.json();
      if (!data?.ok) {
        setActionError(data?.error || 'Errore nel cambio scena');
      } else if (data.state) {
        setObsState((prev) => ({ ...prev, ...data.state }));
        // Aggiorna subito l'anteprima dopo la transizione (350ms)
        setTimeout(() => {
          fetchSnapshot();
        }, 380);
      }
    } catch {
      setActionError('Impossibile contattare il Mac');
    } finally {
      setSwitchingScene(null);
    }
  };

  const handleRecordAction = async (action: 'start' | 'stop' | 'togglePause') => {
    if (!obsState.connected || recordBusy) return;

    // Sicurezza anti-tocco accidentale su Stop Registrazione
    if (action === 'stop' && !confirmStop) {
      setConfirmStop(true);
      if (confirmStopTimerRef.current) clearTimeout(confirmStopTimerRef.current);
      confirmStopTimerRef.current = setTimeout(() => {
        setConfirmStop(false);
      }, 3500);
      return;
    }

    setConfirmStop(false);
    if (confirmStopTimerRef.current) {
      clearTimeout(confirmStopTimerRef.current);
      confirmStopTimerRef.current = null;
    }

    setActionError('');
    setRecordBusy(true);
    try {
      const res = await fetch(`${httpOrigin}/api/obs/record`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!data?.ok) {
        setActionError(data?.error || 'Errore controllo registrazione');
      } else if (data.state) {
        setObsState((prev) => ({ ...prev, ...data.state }));
      }
    } catch {
      setActionError('Impossibile contattare il Mac');
    } finally {
      setRecordBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-[#0b0c10] text-zinc-100 flex flex-col overflow-y-auto font-sans select-none">
      {/* Header Compatto */}
      <header className="px-4 py-3 border-b border-white/[0.08] bg-[#121319] flex items-center justify-between gap-3 shrink-0 sticky top-0 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-base shrink-0">
            🎥
          </span>
          <div className="min-w-0">
            <h1 className="text-sm font-black tracking-tight text-white truncate">
              IMPERIO · Regia OBS
            </h1>
            <div className="flex items-center gap-2 text-[11px] font-semibold">
              <span
                className={`inline-flex items-center gap-1 ${
                  obsState.connected ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    obsState.connected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'
                  }`}
                />
                {obsState.connected ? 'OBS Connesso' : 'OBS Disconnesso'}
              </span>
              {!wsConnected && (
                <span className="text-amber-400">· Mac offline</span>
              )}
            </div>
          </div>
        </div>

        {/* Badge Stato Registrazione Live */}
        <div
          className={`px-3 py-1.5 rounded-lg border text-xs font-black font-mono tabular-nums flex items-center gap-2 shrink-0 ${
            obsState.recording
              ? obsState.recordingPaused
                ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                : 'bg-rose-600/20 border-rose-500/50 text-rose-200'
              : 'bg-white/[0.04] border-white/[0.08] text-zinc-400'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              obsState.recording
                ? obsState.recordingPaused
                  ? 'bg-amber-400'
                  : 'bg-rose-500 animate-pulse'
                : 'bg-zinc-600'
            }`}
          />
          {obsState.recording
            ? `${obsState.recordingPaused ? 'PAUSA' : 'REC'} ${formatObsDuration(liveDurationMs)}`
            : 'FERMA'}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-4xl mx-auto p-4 flex flex-col gap-4">
        {/* 1. MONITOR ANTEPRIMA PROGRAMMA OBS */}
        <section className="rounded-2xl border border-white/[0.10] bg-[#12131a] overflow-hidden shadow-xl">
          <div className="px-4 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Programma Live
              </span>
              {obsState.currentScene && (
                <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-300/35 text-[11px] font-black text-amber-200 truncate">
                  {obsState.currentScene}
                </span>
              )}
            </div>

            {/* Frequenza aggiornamento anteprima */}
            <div className="flex items-center gap-1 bg-black/50 p-1 rounded-lg border border-white/[0.08]">
              {(
                [
                  { ms: 500 as RefreshIntervalMs, label: '2 fps' },
                  { ms: 1000 as RefreshIntervalMs, label: '1 fps' },
                  { ms: 2000 as RefreshIntervalMs, label: '0.5 fps' },
                  { ms: 0 as RefreshIntervalMs, label: 'Pausa' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.ms}
                  type="button"
                  onClick={() => setRefreshMs(opt.ms)}
                  className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                    refreshMs === opt.ms
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full aspect-video bg-black flex items-center justify-center overflow-hidden">
            {obsState.connected && previewSrc ? (
              <>
                <img
                  src={previewSrc}
                  alt="Anteprima Programma OBS"
                  className="w-full h-full object-contain"
                />
                {obsState.recording && !obsState.recordingPaused && (
                  <div className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-rose-600/90 text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg">
                    <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                    REC {formatObsDuration(liveDurationMs)}
                  </div>
                )}
                {refreshMs === 0 && (
                  <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-black/75 border border-white/15 text-[11px] font-bold text-zinc-300">
                    Anteprima in pausa · Tocca 1 fps per riprendere
                  </div>
                )}
              </>
            ) : (
              <div className="px-6 py-8 text-center max-w-md space-y-2">
                <p className="text-sm font-bold text-zinc-200">
                  {obsState.authError
                    ? 'Password OBS WebSocket errata'
                    : !obsState.connected
                    ? 'In attesa del collegamento a OBS sul Mac'
                    : previewError || 'Caricamento anteprima...'}
                </p>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {obsState.authError
                    ? obsState.authError
                    : 'Apri OBS sul Mac, attiva Strumenti → Impostazioni server WebSocket (porta 4455) e inserisci la password nel pannello 🎥 OBS di IMPERIO.'}
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Eventuale avviso errore */}
        {actionError && (
          <div className="px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs font-semibold text-rose-200">
            {actionError}
          </div>
        )}

        {/* 2. SELETTORE SCENE RAPIDO */}
        <section className="rounded-2xl border border-white/[0.10] bg-[#12131a] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Cambio Scena Rapido
            </span>
            {lastFrameAt > 0 && obsState.connected && (
              <span className="text-[11px] font-mono text-zinc-500">
                {obsState.scenes.length} scene
              </span>
            )}
          </div>

          {obsState.scenes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/[0.10] py-6 text-center text-xs text-zinc-500">
              {obsState.connected
                ? 'Nessuna scena trovata in OBS.'
                : 'Le scene di OBS appariranno automaticamente appena collegato.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {obsState.scenes.map((sceneName) => {
                const isActive = obsState.currentScene === sceneName;
                const isSwitching = switchingScene === sceneName;
                const isGoPro = sceneName.toLowerCase().includes('gopro') || sceneName.toLowerCase().includes('cam');

                return (
                  <button
                    key={sceneName}
                    type="button"
                    disabled={!obsState.connected || Boolean(switchingScene)}
                    onClick={() => handleSelectScene(sceneName)}
                    className={`min-h-[60px] px-4 py-3 rounded-xl border text-left flex items-center justify-between gap-3 cursor-pointer transition-all duration-150 active:scale-[0.97] disabled:opacity-50 ${
                      isActive
                        ? 'bg-amber-500/20 border-amber-400 text-white shadow-[0_0_20px_rgba(245,158,11,0.2)]'
                        : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.10] text-zinc-200'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-xl shrink-0">{isGoPro ? '🎥' : '🎬'}</span>
                      <div className="min-w-0">
                        <div className="text-sm font-black tracking-tight truncate">
                          {sceneName}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {isSwitching
                            ? 'Cambio in corso...'
                            : isActive
                            ? 'Attualmente in onda'
                            : 'Tocca per attivare'}
                        </div>
                      </div>
                    </div>

                    {isActive && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-400 text-zinc-950 text-[10px] font-black uppercase tracking-wider shrink-0">
                        ON AIR
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. CONTROLLI REGISTRAZIONE (con doppia conferma su Stop) */}
        <section className="rounded-2xl border border-white/[0.10] bg-[#12131a] p-4 space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-zinc-400 block">
            Controllo Registrazione OBS
          </span>

          <div className="flex flex-wrap items-center gap-3">
            {!obsState.recording ? (
              <button
                type="button"
                disabled={!obsState.connected || recordBusy}
                onClick={() => handleRecordAction('start')}
                className="flex-1 min-h-[52px] px-5 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-transform duration-100 active:scale-[0.97] disabled:opacity-40"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-white" />
                Avvia Registrazione
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!obsState.connected || recordBusy}
                  onClick={() => handleRecordAction('togglePause')}
                  className="flex-1 min-h-[52px] px-4 py-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white text-sm font-bold cursor-pointer transition-transform duration-100 active:scale-[0.97] disabled:opacity-40"
                >
                  {obsState.recordingPaused ? '▶ Riprendi' : '⏸ Pausa'}
                </button>
                <button
                  type="button"
                  disabled={!obsState.connected || recordBusy}
                  onClick={() => handleRecordAction('stop')}
                  className={`flex-1 min-h-[52px] px-4 py-3 rounded-xl text-sm font-black uppercase tracking-wider cursor-pointer transition-all duration-150 active:scale-[0.97] disabled:opacity-40 border ${
                    confirmStop
                      ? 'bg-rose-600 border-rose-300 text-white shadow-[0_0_20px_rgba(225,29,72,0.45)]'
                      : 'bg-rose-950/50 hover:bg-rose-900/60 border-rose-500/40 text-rose-200'
                  }`}
                >
                  {confirmStop ? 'Conferma Stop REC' : '⏹ Ferma REC'}
                </button>
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
