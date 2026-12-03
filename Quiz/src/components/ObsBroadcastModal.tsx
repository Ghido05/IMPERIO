import React, { useEffect, useState } from 'react';
import { CAM_SCENE_RECTS, LAYOUT_B_RECTS } from '../lib/broadcastLayout';

interface BroadcastInfo {
  port: number;
  localBaseUrl: string;
  networkBaseUrl: string;
  hudUrl: string;
  camHudUrl: string;
  fullBroadcastUrl: string;
  broadcastConnected: boolean;
  broadcastCount: number;
}

interface ObsBroadcastModalProps {
  isOpen: boolean;
  onClose: () => void;
  broadcastConnected: boolean;
  broadcastCount: number;
  fallbackServerUrl?: string;
}

const ObsBroadcastModal: React.FC<ObsBroadcastModalProps> = ({
  isOpen,
  onClose,
  broadcastConnected,
  broadcastCount,
  fallbackServerUrl,
}) => {
  const [info, setInfo] = useState<BroadcastInfo | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'scene1' | 'scene2'>('scene1');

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

  if (!isOpen) return null;

  const baseLocal = info?.localBaseUrl || 'http://localhost:3001';
  const baseNet = info?.networkBaseUrl || fallbackServerUrl || baseLocal;
  const hudUrl = info?.hudUrl || `${baseLocal}/?mode=broadcast-hud`;
  const camHudUrl = info?.camHudUrl || `${baseLocal}/?mode=broadcast-hud&scene=cam`;
  const fullNetUrl = info?.fullBroadcastUrl || `${baseNet}/?mode=broadcast`;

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

  const scene1Layers = [
    {
      order: '1 (Sopra)',
      name: 'Sorgente Browser — IMPERIO HUD',
      sourceHint: hudUrl,
      x: 0,
      y: 0,
      w: 1920,
      h: 1080,
      note: 'Trasparente sui riquadri video · 1920×1080 · 30 fps',
    },
    {
      order: '2 (Mezzo)',
      name: 'Dispositivo Cattura Video — GoPro',
      sourceHint: 'Scheda di acquisizione HDMI/USB',
      x: LAYOUT_B_RECTS.gopro.x,
      y: LAYOUT_B_RECTS.gopro.y,
      w: LAYOUT_B_RECTS.gopro.w,
      h: LAYOUT_B_RECTS.gopro.h,
      note: '16:9 esatto nell’angolo in alto a destra',
    },
    {
      order: '3 (Sotto)',
      name: 'Cattura schermo macOS — IMPERIO - Giochi',
      sourceHint: 'Tipo: Cattura Finestra → "IMPERIO - Giochi"',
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
      name: 'Sorgente Browser — Barra Punteggi Cam',
      sourceHint: camHudUrl,
      x: 0,
      y: 0,
      w: 1920,
      h: 1080,
      note: `Fascia punteggi alta ${CAM_SCENE_RECTS.scoreBar.h}px, sotto trasparente`,
    },
    {
      order: '2 (Sotto)',
      name: 'Dispositivo Cattura Video — GoPro',
      sourceHint: 'Stessa sorgente GoPro a tutto schermo',
      x: 0,
      y: 0,
      w: 1920,
      h: 1080,
      note: 'Ideale per scenette, momenti parlati e premiazioni',
    },
  ];

  const activeLayers = activeTab === 'scene1' ? scene1Layers : scene2Layers;

  return (
    <div
      className="fixed inset-0 z-[200] bg-black/75 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-[#141418] border border-white/[0.12] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="px-6 py-4 border-b border-white/[0.08] bg-[#19191f] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-lg">
              🎥
            </span>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">
                Regia OBS Studio — Layout B (L-Frame 1920×1080)
              </h2>
              <p className="text-xs text-zinc-400">
                Overlay punteggi e bonus in tempo reale + coordinate esatte per OBS su Mac M4 Pro
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                broadcastConnected
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                  : 'bg-white/[0.04] text-zinc-400 border-white/[0.10]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  broadcastConnected ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-500'
                }`}
              />
              {broadcastConnected ? `OBS Connesso (${broadcastCount})` : 'OBS Non Collegato'}
            </span>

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
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Anteprima Rapida + Diagramma Layout B */}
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
                {/* Barra Punteggi */}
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

                {/* Slot GoPro */}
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

                {/* Presentazione */}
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

                {/* Colonna Info Destra */}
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

            {/* Azioni Rapide + URL Sorgenti Browser */}
            <div className="rounded-xl border border-white/[0.10] bg-[#0d0d12] p-4 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block">
                  URL Sorgente Browser per OBS
                </span>

                {/* URL 1: HUD Layout B */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-200">
                      Scena 1 — HUD Layout B (Sul Mac)
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-400">Consigliato</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/[0.08] text-[11px] font-mono text-amber-200 truncate">
                      {hudUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy('hud', hudUrl)}
                      className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer shrink-0 transition-transform duration-100 active:scale-[0.97]"
                    >
                      {copiedId === 'hud' ? 'Copiato' : 'Copia'}
                    </button>
                  </div>
                </div>

                {/* URL 2: HUD Scena Cam */}
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-zinc-200 block">
                    Scena 2 — Solo Barra Punteggi su GoPro
                  </span>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/[0.08] text-[11px] font-mono text-zinc-300 truncate">
                      {camHudUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy('cam', camHudUrl)}
                      className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white cursor-pointer shrink-0 transition-transform duration-100 active:scale-[0.97]"
                    >
                      {copiedId === 'cam' ? 'Copiato' : 'Copia'}
                    </button>
                  </div>
                </div>

                {/* URL 3: Completo per 2° PC */}
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-zinc-400 block">
                    Alternativa 2° PC in rete (con presentazione inclusa)
                  </span>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/[0.08] text-[11px] font-mono text-zinc-400 truncate">
                      {fullNetUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy('net', fullNetUrl)}
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/15 border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer shrink-0 transition-transform duration-100 active:scale-[0.97]"
                    >
                      {copiedId === 'net' ? 'Copiato' : 'Copia'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Pulsanti Anteprima Live */}
              <div className="pt-3 border-t border-white/[0.08] flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenPreview('broadcast', 'quiz')}
                  className="flex-1 px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer transition-transform duration-100 active:scale-[0.97]"
                >
                  Apri Anteprima Layout B
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPreview('broadcast-hud', 'cam')}
                  className="px-3 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-zinc-100 text-xs font-semibold cursor-pointer transition-transform duration-100 active:scale-[0.97]"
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
                Coordinate Esatte OBS (Trasforma → Modifica Trasformazione · Cmd+E)
              </span>
              <div className="flex items-center gap-1 bg-black/50 p-1 rounded-lg border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setActiveTab('scene1')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors duration-150 ${
                    activeTab === 'scene1'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Scena 1 · Quiz + GoPro
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('scene2')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors duration-150 ${
                    activeTab === 'scene2'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Scena 2 · Solo GoPro
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[10px] font-bold uppercase tracking-wider text-zinc-400 bg-white/[0.02]">
                    <th className="py-2.5 px-4">Ordine Livello</th>
                    <th className="py-2.5 px-4">Sorgente OBS</th>
                    <th className="py-2.5 px-3 text-right">Posizione X</th>
                    <th className="py-2.5 px-3 text-right">Posizione Y</th>
                    <th className="py-2.5 px-3 text-right">Larghezza</th>
                    <th className="py-2.5 px-4 text-right">Altezza</th>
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

          {/* Checklist Impostazioni Consigliate per Mac M4 Pro */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                1. Encoder Video
              </div>
              <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                <strong>Apple VT H.264 Hardware</strong> · 1920×1080 · <strong>30 fps</strong> · 8.000–10.000 Kbps.
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                2. Formato Sicuro
              </div>
              <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                Registra in <strong>MP4 Ibrido (Hybrid MP4)</strong> o <strong>MKV</strong>: mai corruzione file in caso di imprevisti.
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                3. Audio Pulito
              </div>
              <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                Imposta <strong>Monitoraggio Audio: Disattivato</strong> in OBS per evitare qualsiasi eco in sala.
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                4. Zero Carico GPU
              </div>
              <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                Durante la serata clicca col destro sull’anteprima OBS e disattiva <strong>Abilita anteprima</strong>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ObsBroadcastModal;
