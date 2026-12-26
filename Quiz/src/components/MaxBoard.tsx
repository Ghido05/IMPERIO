import { useEffect, useState } from 'react';
import { assetUrl } from '../lib/assetUrl';
import type { MaxSetup } from '../views/QuizSetupView';

interface MaxBoardProps {
  maxSetup: MaxSetup;
  isPresenter?: boolean;
  interactive?: boolean;
}

export default function MaxBoard({
  maxSetup,
  isPresenter = false,
  interactive = true,
}: MaxBoardProps) {
  const [, setIdbTick] = useState(0);

  useEffect(() => {
    const handleLoaded = () => setIdbTick((t) => t + 1);
    window.addEventListener('idb-file-loaded', handleLoaded);
    return () => window.removeEventListener('idb-file-loaded', handleLoaded);
  }, []);

  // Il placeholder di configurazione compare SOLO sulla vista di controllo del Relatore,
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

  const showPresenterPlaceholder = Boolean(isPresenter && interactive && !isSecondaryPublicWindow);
  const bgUrl = maxSetup?.sfondo ? assetUrl(maxSetup.sfondo) : '';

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
          {showPresenterPlaceholder && (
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
    </div>
  );
}
