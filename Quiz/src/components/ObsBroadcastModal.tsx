import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { CAM_SCENE_RECTS, LAYOUT_B_RECTS } from '../lib/broadcastLayout';
import {
  formatObsDuration,
  type ObsState,
} from '../lib/obsTypes';

interface BroadcastInfo {
  port: number;
  localBaseUrl: string;
  networkBaseUrl: string;
  hudUrl: string;
  camHudUrl: string;
  fullBroadcastUrl: string;
  obsRemoteUrl?: string;
  broadcastConnected: boolean;
  broadcastCount: number;
  obsRemoteCount?: number;
}

interface ObsBroadcastModalProps {
  isOpen: boolean;
  onClose: () => void;
  broadcastConnected: boolean;
  broadcastCount: number;
  obsState: ObsState;
  onObsStateChange?: (next: ObsState) => void;
  fallbackServerUrl?: string;
}

const ObsBroadcastModal: React.FC<ObsBroadcastModalProps> = ({
  isOpen,
  onClose,
  broadcastConnected,
  broadcastCount,
  obsState,
  onObsStateChange,
  fallbackServerUrl,
}) => {
  const [info, setInfo] = useState<BroadcastInfo | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [mainTab, setMainTab] = useState<'remote' | 'setup'>('remote');
  const [coordTab, setCoordTab] = useState<'scene1' | 'scene2'>('scene1');

  // Configurazione WebSocket OBS
  const [obsHost, setObsHost] = useState(obsState.config.host || '127.0.0.1');
  const [obsPort, setObsPort] = useState(String(obsState.config.port || 4455));
  const [obsPassword, setObsPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordDirty, setPasswordDirty] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  // Anteprima live Programma OBS + QR Code regia remota
  const [remoteQrUrl, setRemoteQrUrl] = useState('');
  const [previewSrc, setPreviewSrc] = useState('');
  const [switchingScene, setSwitchingScene] = useState<string | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);
  const [liveDurationMs, setLiveDurationMs] = useState(obsState.recordingDurationMs || 0);
  const [statusFeedback, setStatusFeedback] = useState('');

  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const durationAnchorRef = useRef<{ baseMs: number; at: number }>({ baseMs: 0, at: Date.now() });

  useEffect(() => {
    if (!isOpen) return;
    setObsHost(obsState.config.host || '127.0.0.1');
    setObsPort(String(obsState.config.port || 4455));
    setObsPassword('');
    setShowPassword(false);
    setPasswordDirty(false);
    setStatusFeedback('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (obsState.connected || obsState.authError || obsState.lastError) {
      setStatusFeedback('');
    }
  }, [obsState.connected, obsState.authError, obsState.lastError]);

  useEffect(() => {
    if (!isOpen) return;
    const electron = (window as any).electron;
    if (electron?.getBroadcastInfo) {
      electron
        .getBroadcastInfo()
        .then((res: BroadcastInfo) => setInfo(res))
        .catch(() => {});
    }
  }, [isOpen, broadcastConnected, broadcastCount]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    durationAnchorRef.current = {
      baseMs: obsState.recordingDurationMs || 0,
      at: Date.now(),
    };
    setLiveDurationMs(obsState.recordingDurationMs || 0);
  }, [obsState.recordingDurationMs, obsState.recording, obsState.recordingPaused]);

  useEffect(() => {
    if (!isOpen || !obsState.connected || !obsState.recording || obsState.recordingPaused) return;
    const id = setInterval(() => {
      const { baseMs, at } = durationAnchorRef.current;
      setLiveDurationMs(baseMs + (Date.now() - at));
    }, 1000);
    return () => clearInterval(id);
  }, [isOpen, obsState.connected, obsState.recording, obsState.recordingPaused]);

  const baseLocal = info?.localBaseUrl || 'http://localhost:3001';
  const baseNet = info?.networkBaseUrl || fallbackServerUrl || baseLocal;
  const hudUrl = info?.hudUrl || `${baseLocal}/?mode=broadcast-hud`;
  const camHudUrl = info?.camHudUrl || `${baseLocal}/?mode=broadcast-hud&scene=cam`;
  const fullNetUrl = info?.fullBroadcastUrl || `${baseNet}/?mode=broadcast`;
  const obsRemoteUrl = info?.obsRemoteUrl || `${baseNet}/?mode=obs-remote`;

  useEffect(() => {
    if (!isOpen || !obsRemoteUrl) return;
    QRCode.toDataURL(obsRemoteUrl, { width: 220, margin: 2 })
      .then((dataUrl) => setRemoteQrUrl(dataUrl))
      .catch(() => {});
  }, [isOpen, obsRemoteUrl]);

  const fetchModalPreview = useCallback(async () => {
    const electron = (window as any).electron;
    if (!electron?.getObsScreenshot) return;
    try {
      const res = await electron.getObsScreenshot({ width: 640, height: 360, quality: 60 });
      if (res?.ok && res.imageData) {
        setPreviewSrc(res.imageData);
      }
    } catch {}
  }, []);

  // Polling leggero (1 fps) dell'anteprima OBS solo quando il modale è aperto sul tab Controllo
  useEffect(() => {
    if (!isOpen || mainTab !== 'remote' || !obsState.connected) {
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const loop = async () => {
      if (cancelled) return;
      await fetchModalPreview();
      if (!cancelled) {
        timer = setTimeout(loop, 1000);
      }
    };
    loop();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [isOpen, mainTab, obsState.connected, obsState.currentScene, fetchModalPreview]);

  useEffect(() => {
    return () => {
      if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
    };
  }, []);

  if (!isOpen) return null;

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr));
    }, 1800);
  };

  const handleOpenPreview = (mode: 'broadcast' | 'broadcast-hud', scene: 'quiz' | 'cam' = 'quiz') => {
    const electron = (window as any).electron;
    if (electron?.openBroadcastPreview) {
      electron.openBroadcastPreview({ mode, scene });
    } else {
      window.open(`/?mode=${mode}&preview=1${scene === 'cam' ? '&scene=cam' : ''}`, '_blank');
    }
  };

  const handleSaveObsConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const electron = (window as any).electron;
    if (!electron?.updateObsConfig) return;
    setSavingConfig(true);
    setStatusFeedback('');
    try {
      const payload: Record<string, unknown> = {
        enabled: true,
        host: obsHost.trim() || '127.0.0.1',
        port: parseInt(obsPort, 10) || 4455,
      };
      if (passwordDirty) {
        payload.password = obsPassword;
      } else {
        payload.keepPassword = true;
      }
      const res = await electron.updateObsConfig(payload);
      if (res?.state && onObsStateChange) {
        onObsStateChange(res.state);
      }
      setPasswordDirty(false);
      setObsPassword('');
      setStatusFeedback('Configurazione salvata · Connessione in corso...');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSetScene = async (sceneName: string) => {
    const electron = (window as any).electron;
    if (!electron?.setObsScene || switchingScene) return;
    setSwitchingScene(sceneName);
    try {
      const res = await electron.setObsScene(sceneName);
      if (res?.state && onObsStateChange) {
        onObsStateChange(res.state);
      }
      setTimeout(() => fetchModalPreview(), 380);
    } finally {
      setSwitchingScene(null);
    }
  };

  const handleRecordAction = async (action: 'start' | 'stop' | 'togglePause') => {
    const electron = (window as any).electron;
    if (!electron?.controlObsRecord) return;

    if (action === 'stop' && !confirmStop) {
      setConfirmStop(true);
      if (stopTimerRef.current) clearTimeout(stopTimerRef.current);
      stopTimerRef.current = setTimeout(() => setConfirmStop(false), 3500);
      return;
    }
    setConfirmStop(false);
    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }

    const res = await electron.controlObsRecord(action);
    if (res?.state && onObsStateChange) {
      onObsStateChange(res.state);
    }
  };

  const scene1Layers = [
    {
      order: '1 (Sopra)',
      name: 'Browser — IMPERIO HUD',
      x: 0,
      y: 0,
      w: 1920,
      h: 1080,
      note: 'Trasparente sui riquadri video · 1920×1080 · 30 fps',
    },
    {
      order: '2 (Mezzo)',
      name: 'Dispositivo di cattura video — GoPro',
      x: LAYOUT_B_RECTS.gopro.x,
      y: LAYOUT_B_RECTS.gopro.y,
      w: LAYOUT_B_RECTS.gopro.w,
      h: LAYOUT_B_RECTS.gopro.h,
      note: '16:9 esatto nell’angolo in alto a destra',
    },
    {
      order: '3 (Sotto)',
      name: 'Cattura schermo macOS — IMPERIO - Giochi',
      x: LAYOUT_B_RECTS.presentation.x,
      y: LAYOUT_B_RECTS.presentation.y,
      w: LAYOUT_B_RECTS.presentation.w,
      h: LAYOUT_B_RECTS.presentation.h,
      note: '16:9 esatto · zero tagli e zero doppio rendering',
    },
  ];

  const scene2Layers = [
    {
      order: '1 (Sopra)',
      name: 'Browser — IMPERIO HUD Cam',
      x: 0,
      y: 0,
      w: 1920,
      h: 1080,
      note: `Fascia punteggi alta ${CAM_SCENE_RECTS.scoreBar.h}px, sotto trasparente`,
    },
    {
      order: '2 (Sotto)',
      name: 'Dispositivo di cattura video — GoPro',
      x: 0,
      y: 0,
      w: 1920,
      h: 1080,
      note: 'Stessa sorgente GoPro a tutto schermo',
    },
  ];

  const activeLayers = coordTab === 'scene1' ? scene1Layers : scene2Layers;

  return (
    <div
      className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[90vh] bg-[#141418] border border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header con Tab Switcher */}
        <header className="px-6 py-4 border-b border-white/[0.08] bg-[#19191f] flex items-center justify-between gap-4 shrink-0 flex-wrap">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-lg">
              🎥
            </span>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">
                Regia OBS Studio &amp; Controllo Remoto
              </h2>
              <p className="text-xs text-zinc-400">
                Cambio scena in 1 click, monitoraggio live su telefono/iPad e coordinate Layout B
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 bg-black/45 p-1 rounded-xl border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setMainTab('remote')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors duration-150 ${
                  mainTab === 'remote'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Regia &amp; Monitor Remoto
              </button>
              <button
                type="button"
                onClick={() => setMainTab('setup')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors duration-150 ${
                  mainTab === 'setup'
                    ? 'bg-amber-500 text-zinc-950'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Coordinate &amp; URL OBS
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-zinc-300 hover:text-white flex items-center justify-center text-sm font-bold cursor-pointer transition-transform duration-100 active:scale-[0.97]"
              title="Chiudi (Esc)"
            >
              ✕
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {mainTab === 'remote' ? (
            <>
              {/* Barra Collegamento OBS WebSocket */}
              <form
                onSubmit={handleSaveObsConfig}
                className="rounded-xl border border-white/[0.10] bg-[#0d0d12] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        obsState.connected
                          ? 'bg-emerald-400 animate-pulse'
                          : obsState.authError
                          ? 'bg-rose-500'
                          : 'bg-zinc-500'
                      }`}
                    />
                    <span className="text-xs font-bold text-white">
                      {obsState.connected
                        ? `OBS WebSocket Connesso (${obsState.scenes.length} scene)`
                        : obsState.authError
                        ? 'Autenticazione OBS fallita'
                        : 'OBS WebSocket non ancora connesso'}
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-400">
                    In OBS attiva: <strong className="text-zinc-200">Strumenti → Impostazioni server WebSocket</strong>
                  </span>
                </div>

                {(obsState.authError || obsState.lastError) && !obsState.connected && (
                  <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs font-semibold text-rose-200">
                    {obsState.authError || obsState.lastError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_1.5fr_auto] gap-2.5 items-end">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Host OBS
                      </label>
                      {obsHost !== '127.0.0.1' && (
                        <button
                          type="button"
                          onClick={() => setObsHost('127.0.0.1')}
                          className="text-[10px] font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
                          title="Usa 127.0.0.1 se OBS gira su questo stesso Mac"
                        >
                          Usa 127.0.0.1
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={obsHost}
                      onChange={(e) => setObsHost(e.target.value)}
                      onKeyDown={(e) => e.stopPropagation()}
                      placeholder="127.0.0.1"
                      className="w-full px-3 py-1.5 rounded-lg bg-black/60 border border-white/[0.12] text-xs font-mono text-white focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Porta
                    </label>
                    <input
                      type="number"
                      value={obsPort}
                      onChange={(e) => setObsPort(e.target.value)}
                      onKeyDown={(e) => e.stopPropagation()}
                      placeholder="4455"
                      className="w-full px-3 py-1.5 rounded-lg bg-black/60 border border-white/[0.12] text-xs font-mono text-white focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Password Server WebSocket
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="text-[10px] font-bold text-zinc-400 hover:text-white cursor-pointer"
                      >
                        {showPassword ? 'Nascondi' : 'Mostra'}
                      </button>
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={obsPassword}
                      onChange={(e) => {
                        setObsPassword(e.target.value);
                        setPasswordDirty(true);
                      }}
                      onKeyDown={(e) => e.stopPropagation()}
                      placeholder={
                        obsState.config.hasPassword
                          ? '•••••••• (già salvata · digita per cambiare)'
                          : 'Lascia vuoto se autenticazione disattivata'
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-black/60 border border-white/[0.12] text-xs font-mono text-white focus:border-amber-400"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingConfig}
                    className="px-4 py-1.5 h-[32px] rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer transition-transform duration-100 active:scale-[0.97] disabled:opacity-50"
                  >
                    {savingConfig ? 'Salvo...' : 'Salva & Connetti'}
                  </button>
                </div>

                {statusFeedback && !obsState.connected && !obsState.authError && !obsState.lastError && (
                  <p className="text-[11px] text-amber-300 font-medium">{statusFeedback}</p>
                )}
              </form>

              {/* Griglia: Monitor Live + Cambio Scena a sx · QR Regia Remota a dx */}
              <div className="grid grid-cols-1 lg:grid-cols-[1.45fr_1fr] gap-4 items-stretch">
                {/* Colonna Sinistra: Anteprima Live OBS + Scene + REC */}
                <div className="rounded-xl border border-white/[0.10] bg-[#0d0d12] p-4 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Programma Live OBS (1 fps)
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[11px] font-black font-mono tabular-nums border ${
                        obsState.recording
                          ? 'bg-rose-600/20 border-rose-500/45 text-rose-200'
                          : 'bg-white/[0.04] border-white/[0.08] text-zinc-400'
                      }`}
                    >
                      {obsState.recording
                        ? `${obsState.recordingPaused ? 'PAUSA' : 'REC'} ${formatObsDuration(liveDurationMs)}`
                        : 'REC FERMA'}
                    </span>
                  </div>

                  {/* Preview Video 16:9 */}
                  <div className="relative w-full aspect-video rounded-lg overflow-hidden bg-black border border-white/[0.10] flex items-center justify-center">
                    {obsState.connected && previewSrc ? (
                      <img
                        src={previewSrc}
                        alt="Programma Live OBS"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <div className="px-6 text-center space-y-1.5">
                        <p className="text-xs font-bold text-zinc-300">
                          {obsState.connected
                            ? 'Caricamento anteprima da OBS...'
                            : 'Collega OBS WebSocket per vedere qui cosa registra OBS'}
                        </p>
                        <p className="text-[11px] text-zinc-500">
                          In OBS: Strumenti → Impostazioni server WebSocket → spunta Abilita server WebSocket (porta 4455) e copia la password qui sopra.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Scene & Controllo REC */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {obsState.scenes.length > 0 ? (
                        obsState.scenes.map((sceneName) => {
                          const isActive = obsState.currentScene === sceneName;
                          return (
                            <button
                              key={sceneName}
                              type="button"
                              disabled={!obsState.connected || Boolean(switchingScene)}
                              onClick={() => handleSetScene(sceneName)}
                              className={`px-3.5 py-2 rounded-lg text-xs font-bold border cursor-pointer transition-all duration-150 active:scale-[0.97] ${
                                isActive
                                  ? 'bg-amber-500 text-zinc-950 border-amber-300 shadow-lg shadow-amber-500/20'
                                  : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/[0.10] text-zinc-100'
                              }`}
                            >
                              {isActive ? '● ' : ''}
                              {sceneName}
                            </button>
                          );
                        })
                      ) : (
                        <span className="text-xs text-zinc-500">
                          Nessuna scena caricata (apri OBS e abilita il server WebSocket).
                        </span>
                      )}
                    </div>

                    <div className="pt-2 border-t border-white/[0.08] flex items-center gap-2">
                      {!obsState.recording ? (
                        <button
                          type="button"
                          disabled={!obsState.connected}
                          onClick={() => handleRecordAction('start')}
                          className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider cursor-pointer transition-transform duration-100 active:scale-[0.97] disabled:opacity-40"
                        >
                          ● Avvia Registrazione OBS
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={!obsState.connected}
                            onClick={() => handleRecordAction('togglePause')}
                            className="px-3.5 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white text-xs font-bold cursor-pointer active:scale-[0.97]"
                          >
                            {obsState.recordingPaused ? '▶ Riprendi' : '⏸ Pausa'}
                          </button>
                          <button
                            type="button"
                            disabled={!obsState.connected}
                            onClick={() => handleRecordAction('stop')}
                            className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider cursor-pointer border active:scale-[0.97] ${
                              confirmStop
                                ? 'bg-rose-600 border-rose-300 text-white'
                                : 'bg-rose-950/60 hover:bg-rose-900/70 border-rose-500/40 text-rose-200'
                            }`}
                          >
                            {confirmStop ? 'Conferma Stop REC' : '⏹ Ferma REC'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Colonna Destra: Monitor & Regia su Altro Dispositivo (QR Code) */}
                <div className="rounded-xl border border-white/[0.10] bg-[#0d0d12] p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                        Monitor OBS su Telefono / iPad / 2° PC
                      </span>
                      {(info?.obsRemoteCount || 0) > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-bold text-emerald-300">
                          {info?.obsRemoteCount} attivo
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Inquadra questo QR Code da qualsiasi dispositivo sulla <strong>stessa Wi-Fi</strong> per vedere in tempo reale cosa riprende OBS (GoPro + Quiz + Punteggi) e cambiare scena al volo, senza installare app.
                    </p>
                  </div>

                  <div className="flex flex-col items-center justify-center py-2">
                    {remoteQrUrl ? (
                      <div className="bg-white p-3 rounded-xl shadow-lg">
                        <img
                          src={remoteQrUrl}
                          alt="QR Code Regia Remota OBS"
                          className="w-44 h-44"
                        />
                      </div>
                    ) : (
                      <div className="w-44 h-44 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-xs text-zinc-500">
                        Generazione QR...
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                      URL Regia Remota
                    </span>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/[0.08] text-[11px] font-mono text-amber-200 truncate">
                        {obsRemoteUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy('remote', obsRemoteUrl)}
                        className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer shrink-0 active:scale-[0.97]"
                      >
                        {copiedId === 'remote' ? 'Copiato' : 'Copia'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* TAB 2: COORDINATE E URL DI CONFIGURAZIONE OBS */}
              <div className="grid grid-cols-1 md:grid-cols-[1.25fr_1fr] gap-4 items-stretch">
                {/* Schema proporzionale 16:9 */}
                <div className="rounded-xl border border-white/[0.10] bg-[#0d0d12] p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Mappa Canvas OBS · 1920 × 1080
                    </span>
                    <span className="text-[10px] font-mono text-amber-300/90">
                      16:9 Esatto (Zero Tagli)
                    </span>
                  </div>

                  <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-amber-400/35 bg-zinc-950">
                    <div
                      className="absolute bg-amber-500/20 border-r border-b border-amber-300/50 flex flex-col items-center justify-center p-1 text-center"
                      style={{ left: '0%', top: '0%', width: '78.33%', height: '21.67%' }}
                    >
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-200">
                        Barra Punteggi + 4 Bonus
                      </span>
                      <span className="text-[9px] font-mono text-amber-100/70">
                        0, 0 · 1504 × 234
                      </span>
                    </div>

                    <div
                      className="absolute bg-emerald-500/20 border-b border-emerald-400/50 flex flex-col items-center justify-center p-1 text-center"
                      style={{ left: '78.33%', top: '0%', width: '21.67%', height: '21.67%' }}
                    >
                      <span className="text-[10px] font-black uppercase text-emerald-200">
                        GoPro
                      </span>
                      <span className="text-[9px] font-mono text-emerald-100/75">
                        416 × 234
                      </span>
                    </div>

                    <div
                      className="absolute bg-blue-500/15 border-r border-white/15 flex flex-col items-center justify-center p-2 text-center"
                      style={{ left: '0%', top: '21.67%', width: '78.33%', height: '78.33%' }}
                    >
                      <span className="text-xs font-black uppercase tracking-wider text-blue-200">
                        Presentazione Quiz (IMPERIO - Giochi)
                      </span>
                      <span className="text-[10px] font-mono text-blue-100/70 mt-0.5">
                        X: 0 · Y: 234 · 1504 × 846 (16:9)
                      </span>
                    </div>

                    <div
                      className="absolute bg-zinc-800/70 flex flex-col items-center justify-center p-1.5 text-center"
                      style={{ left: '78.33%', top: '21.67%', width: '21.67%', height: '78.33%' }}
                    >
                      <span className="text-[10px] font-black uppercase text-zinc-200">
                        Info Live
                      </span>
                      <span className="text-[9px] text-zinc-400 mt-0.5 leading-tight">
                        Gioco · Buzzer
                        <br />
                        Classifica · Log
                      </span>
                      <span className="text-[9px] font-mono text-zinc-400 mt-1">
                        416 × 846
                      </span>
                    </div>
                  </div>
                </div>

                {/* URL Sorgenti Browser + Anteprima */}
                <div className="rounded-xl border border-white/[0.10] bg-[#0d0d12] p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        URL Sorgente Browser OBS
                      </span>
                      <span
                        className={`text-[10px] font-bold ${
                          broadcastConnected ? 'text-emerald-400' : 'text-zinc-500'
                        }`}
                      >
                        {broadcastConnected ? `HUD Attivo (${broadcastCount})` : 'HUD non connesso'}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <span className="text-xs font-semibold text-zinc-200 block">
                        Scena 1 — Layout Quiz (HUD)
                      </span>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/[0.08] text-[11px] font-mono text-amber-200 truncate">
                          {hudUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopy('hud', hudUrl)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer shrink-0 active:scale-[0.97]"
                        >
                          {copiedId === 'hud' ? 'Copiato' : 'Copia'}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-xs font-semibold text-zinc-200 block">
                        Scena 2 — Layout GoPro (solo barra sopra)
                      </span>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/[0.08] text-[11px] font-mono text-zinc-300 truncate">
                          {camHudUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopy('cam', camHudUrl)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer shrink-0 active:scale-[0.97]"
                        >
                          {copiedId === 'cam' ? 'Copiato' : 'Copia'}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-xs font-semibold text-zinc-400 block">
                        Alternativa 2° PC in rete (con presentazione)
                      </span>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/[0.08] text-[11px] font-mono text-zinc-400 truncate">
                          {fullNetUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopy('net', fullNetUrl)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/15 border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer shrink-0 active:scale-[0.97]"
                        >
                          {copiedId === 'net' ? 'Copiato' : 'Copia'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/[0.08] flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenPreview('broadcast', 'quiz')}
                      className="flex-1 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer active:scale-[0.97]"
                    >
                      Apri Anteprima Layout B
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenPreview('broadcast-hud', 'cam')}
                      className="px-3 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-zinc-100 text-xs font-semibold cursor-pointer active:scale-[0.97]"
                    >
                      Anteprima Cam
                    </button>
                  </div>
                </div>
              </div>

              {/* Tabella Coordinate Esatte OBS */}
              <div className="rounded-xl border border-white/[0.10] bg-[#0d0d12] overflow-hidden">
                <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                    Coordinate Esatte OBS (Cmd + E · Scala ai limiti interni)
                  </span>
                  <div className="flex items-center gap-1 bg-black/50 p-1 rounded-lg border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setCoordTab('scene1')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                        coordTab === 'scene1'
                          ? 'bg-amber-500 text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Layout Quiz
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoordTab('scene2')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                        coordTab === 'scene2'
                          ? 'bg-amber-500 text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      Layout GoPro
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-[10px] font-bold uppercase tracking-wider text-zinc-400 bg-white/[0.02]">
                        <th className="py-2.5 px-4">Ordine</th>
                        <th className="py-2.5 px-4">Sorgente OBS</th>
                        <th className="py-2.5 px-3 text-right">X</th>
                        <th className="py-2.5 px-3 text-right">Y</th>
                        <th className="py-2.5 px-3 text-right">Largh.</th>
                        <th className="py-2.5 px-4 text-right">Alt.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06] text-xs">
                      {activeLayers.map((layer) => (
                        <tr key={layer.order} className="hover:bg-white/[0.02]">
                          <td className="py-3 px-4 font-bold text-amber-300 whitespace-nowrap">
                            {layer.order}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-white">{layer.name}</div>
                            <div className="text-[11px] text-zinc-400 mt-0.5">{layer.note}</div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-zinc-100">
                            {layer.x}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-zinc-100">
                            {layer.y}
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-emerald-300">
                            {layer.w}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-emerald-300">
                            {layer.h}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Checklist M4 Pro */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    1. Encoder Video
                  </div>
                  <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                    <strong>Apple VT H.264 Hardware</strong> · 1920×1080 · <strong>30 fps</strong> · 8–10 Mbps.
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    2. Formato Sicuro
                  </div>
                  <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                    Registra in <strong>MP4 Ibrido (.mp4)</strong> o <strong>MKV</strong>: nessuna corruzione file.
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    3. Audio Pulito
                  </div>
                  <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                    <strong>Monitoraggio Audio: Disattivato</strong> su tutte le sorgenti OBS (zero eco).
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    4. Zero Carico GPU
                  </div>
                  <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                    Disattiva <strong>Abilita anteprima</strong> su OBS: controlli tutto da telefono/iPad!
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ObsBroadcastModal;
