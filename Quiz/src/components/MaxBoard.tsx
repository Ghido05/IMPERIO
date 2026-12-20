import { useEffect, useState } from 'react';
import { assetUrl } from '../lib/assetUrl';
import type { MaxSetup } from '../views/QuizSetupView';

interface MaxBoardProps {
  maxSetup: MaxSetup;
  isPresenter?: boolean;
  interactive?: boolean;
  audioPlaying?: boolean;
  onToggleAudio?: () => void;
}

export default function MaxBoard({
  maxSetup,
  isPresenter = false,
  interactive = true,
  audioPlaying = false,
  onToggleAudio,
}: MaxBoardProps) {
  const [, setIdbTick] = useState(0);

  useEffect(() => {
    const handleLoaded = () => setIdbTick((t) => t + 1);
    window.addEventListener('idb-file-loaded', handleLoaded);
    return () => window.removeEventListener('idb-file-loaded', handleLoaded);
  }, []);

  // Il tasto Play nell'angolo deve comparire SOLO sulla vista di controllo del Relatore,
  // MAI sulla finestra di presentazione pubblica / broadcast / iPad.
  const isSecondaryPublicWindow = (() => {
    if (typeof window === 'undefined') return false;
    const mode = new URLSearchParams(window.location.search).get('mode');
    return (
      mode === 'games' ||
      mode === 'scores' ||
      mode === 'broadcast' ||
      mode === 'broadcast-hud' ||
      mode === 'ipad' ||
      mode === 'obs-remote'
    );
  })();

  const showCornerPlayControl = Boolean(isPresenter && interactive && !isSecondaryPublicWindow);
  const bgUrl = maxSetup?.sfondo ? assetUrl(maxSetup.sfondo) : '';
  const hasAudio = Boolean(maxSetup?.audio && maxSetup.audio.trim() !== '');

  return (
    <div className="absolute inset-0 z-[100] w-[1920px] h-[1080px] bg-black overflow-hidden select-none animate-in fade-in duration-300">
      {bgUrl ? (
        <img
          src={bgUrl}
          alt="Sfondo Max"
          className="w-full h-full object-cover object-center pointer-events-none"
        />
      ) : (
        <div className="w-full h-full bg-gradient-to-br from-[#0e1322] via-[#090b12] to-[#130e24] flex items-center justify-center">
          {showCornerPlayControl && (
            <div className="px-10 py-6 rounded-3xl bg-black/60 border-2 border-dashed border-cyan-400/40 text-center space-y-2 backdrop-blur-md">
              <div className="text-5xl">🎬</div>
              <p className="text-2xl font-black text-cyan-200 uppercase tracking-wider">
                Max — Nessuna immagine collegata
              </p>
              <p className="text-lg text-white/60">
                Collega l&apos;immagine di sfondo nel Setup (box &quot;Max&quot; sotto Mille e una Nadia)
              </p>
            </div>
          )}
        </div>
      )}

      {/* Tasto Play / Pausa nell'angolo in basso a destra — SOLO vista Relatore, mai su schermo pubblico */}
      {showCornerPlayControl && (
        <button
          type="button"
          onClick={() => onToggleAudio?.()}
          disabled={!hasAudio}
          className={`absolute bottom-10 right-10 z-30 flex items-center gap-4 px-8 py-5 rounded-3xl border-2 font-black text-2xl uppercase tracking-wider shadow-[0_14px_45px_rgba(0,0,0,0.75)] backdrop-blur-xl transition-all active:scale-95 ${
            !hasAudio
              ? 'bg-black/70 border-white/20 text-white/40 cursor-not-allowed'
              : audioPlaying
              ? 'bg-emerald-500/90 hover:bg-emerald-400 border-emerald-200 text-slate-950 shadow-[0_0_40px_rgba(16,185,129,0.75)] animate-pulse cursor-pointer'
              : 'bg-cyan-500/90 hover:bg-cyan-400 border-cyan-200 text-slate-950 shadow-[0_0_35px_rgba(6,182,212,0.6)] cursor-pointer'
          }`}
          title={
            hasAudio
              ? 'Avvia o metti in pausa l\'audio di Max (Tasto M) — non visibile al pubblico'
              : 'Collega un file audio nel Setup (box Max)'
          }
        >
          <span className="text-3xl leading-none">
            {!hasAudio ? '🔇' : audioPlaying ? '⏸' : '▶'}
          </span>
          <span>
            {!hasAudio ? 'Nessun Audio' : audioPlaying ? 'Pausa Audio' : 'Play Audio'}
          </span>
        </button>
      )}
    </div>
  );
}
