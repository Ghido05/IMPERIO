import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useGameData } from './context/GameDataContext';
import { assetUrl } from './lib/assetUrl';
import { useSyncedState } from './hooks/useSyncedState';
import type { TitoliDiCodaSection, TitoliDiCodaSetup } from './views/QuizSetupView';

interface TitoliDiCodaData extends Partial<TitoliDiCodaSetup> {
  slideId?: string;
}

interface CreditsPlayState {
  status: 'idle' | 'playing' | 'paused' | 'ended';
  startedAtMs: number;
  offsetSec: number;
}

interface TitoliDiCodaBoardProps {
  interactive?: boolean;
  revealAll?: boolean;
  isPresenter?: boolean;
}

const SPEED_PX_PER_SEC: Record<'lenta' | 'normale' | 'veloce', number> = {
  lenta: 68,
  normale: 105,
  veloce: 155,
};

const STAGE_HEIGHT = 1080;

const INITIAL_PLAY_STATE: CreditsPlayState = {
  status: 'idle',
  startedAtMs: 0,
  offsetSec: 0,
};

function parseNames(raw: string): string[] {
  return (raw || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export default function TitoliDiCodaBoard({
  interactive = true,
  revealAll = false,
  isPresenter,
}: TitoliDiCodaBoardProps) {
  const data = useGameData<TitoliDiCodaData>();
  const slideId = data?.slideId || 'box5_titoli_coda';

  const [idbTick, setIdbTick] = useState(0);
  useEffect(() => {
    const onIdbLoaded = () => setIdbTick((t) => t + 1);
    window.addEventListener('idb-file-loaded', onIdbLoaded);
    return () => window.removeEventListener('idb-file-loaded', onIdbLoaded);
  }, []);

  const isPresenterMode = useMemo(() => {
    if (isPresenter !== undefined) return isPresenter;
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('sandbox') === 'true') return true;
    const mode = params.get('mode');
    if (
      mode === 'games' ||
      mode === 'scores' ||
      mode === 'broadcast' ||
      mode === 'broadcast-hud' ||
      mode === 'ipad' ||
      mode === 'obs-remote' ||
      params.get('project') === 'true'
    ) {
      return false;
    }
    return true;
  }, [isPresenter]);

  const canPlayAudio = interactive && isPresenterMode;

  const titolo = (data?.titolo || 'IMPERIO VIII').trim();
  const sottotitolo = (data?.sottotitolo || 'TITOLI DI CODA').trim();
  const fraseFinale = (data?.fraseFinale || 'GRAZIE A TUTTI PER AVER PARTECIPATO!').trim();
  const velocita: 'lenta' | 'normale' | 'veloce' =
    data?.velocita === 'lenta' || data?.velocita === 'veloce' ? data.velocita : 'normale';
  const pxPerSec = SPEED_PX_PER_SEC[velocita];

  const bgUrl = useMemo(
    () => (data?.sfondo && data.sfondo.trim() ? assetUrl(data.sfondo) : ''),
    [data?.sfondo, idbTick]
  );
  const oscuramento = typeof data?.oscuramentoSfondo === 'number'
    ? Math.max(0, Math.min(92, data.oscuramentoSfondo))
    : 60;

  const audioUrl = useMemo(
    () => (data?.audioUrl && data.audioUrl.trim() ? assetUrl(data.audioUrl) : ''),
    [data?.audioUrl, idbTick]
  );

  const validSections = useMemo(() => {
    const raw: TitoliDiCodaSection[] = Array.isArray(data?.sezioni) ? data.sezioni : [];
    return raw
      .map((sec) => ({
        id: sec.id,
        ruolo: (sec.ruolo || '').trim(),
        nomi: parseNames(sec.nomi || ''),
      }))
      .filter((sec) => sec.ruolo.length > 0 || sec.nomi.length > 0);
  }, [data?.sezioni]);

  // Stato sincronizzato tra Relatore, Schermo Pubblico e Broadcast
  const [playState, setPlayState] = useSyncedState<CreditsPlayState>(
    `playstate_${slideId}_credits_state`,
    INITIAL_PLAY_STATE
  );

  const contentRef = useRef<HTMLDivElement | null>(null);
  const [contentHeight, setContentHeight] = useState<number>(1400);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [isMusicMuted, setIsMusicMuted] = useState<boolean>(false);
  const [showControls, setShowControls] = useState<boolean>(true);
  const hideControlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fadeIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Misura dinamica dell'altezza reale del blocco titoli
  useEffect(() => {
    const measure = () => {
      if (contentRef.current) {
        const h = contentRef.current.scrollHeight;
        if (h > 0) setContentHeight(h);
      }
    };
    measure();
    const timer = setTimeout(measure, 120);
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', measure);
    };
  }, [titolo, sottotitolo, fraseFinale, validSections]);

  // Distanza totale di scorrimento: parte subito sotto lo schermo (+STAGE_HEIGHT)
  // e scorre finché la card finale non arriva esattamente al centro (STAGE_HEIGHT / 2).
  // L'ultimo blocco (closing card) ha altezza ~420px; fermarsi quando il fondo raggiunge STAGE_HEIGHT - 120
  // lascia la frase finale perfettamente centrata sullo schermo.
  const endOffsetPx = Math.max(STAGE_HEIGHT, contentHeight - STAGE_HEIGHT * 0.5 + 160);
  const totalDistancePx = STAGE_HEIGHT + endOffsetPx;
  const totalDurationSec = Math.max(6, totalDistancePx / pxPerSec);

  const clearAudioFade = useCallback(() => {
    if (fadeIntervalRef.current) {
      clearInterval(fadeIntervalRef.current);
      fadeIntervalRef.current = null;
    }
  }, []);

  const stopAudio = useCallback(() => {
    clearAudioFade();
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        audioRef.current.volume = 1;
      } catch {}
    }
  }, [clearAudioFade]);

  const fadeOutEndingAudio = useCallback(() => {
    clearAudioFade();
    const audio = audioRef.current;
    if (!audio || audio.paused) return;
    const steps = 25;
    const startVol = audio.volume;
    let step = 0;
    fadeIntervalRef.current = setInterval(() => {
      step += 1;
      const nextVol = Math.max(0, startVol * (1 - step / steps));
      try {
        audio.volume = nextVol;
      } catch {}
      if (step >= steps) {
        clearAudioFade();
        try {
          audio.pause();
          audio.volume = 1;
        } catch {}
      }
    }, 100);
  }, [clearAudioFade]);

  // Inizializzazione audio di sottofondo (solo Relatore)
  useEffect(() => {
    if (!canPlayAudio || !audioUrl) {
      if (audioRef.current) {
        stopAudio();
        audioRef.current = null;
      }
      return;
    }
    if (!audioRef.current || audioRef.current.src !== audioUrl) {
      stopAudio();
      const audio = new Audio(audioUrl);
      audio.preload = 'auto';
      audio.loop = true;
      audio.volume = isMusicMuted ? 0 : 1;
      audioRef.current = audio;
    }
  }, [canPlayAudio, audioUrl, stopAudio]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMusicMuted;
    }
  }, [isMusicMuted]);

  // Cleanup audio all'unmount
  useEffect(() => {
    return () => {
      stopAudio();
      audioRef.current = null;
    };
  }, [stopAudio]);

  // Sincronizza la musica con lo stato di play/pause/ended
  useEffect(() => {
    if (!canPlayAudio || !audioRef.current) return;
    if (playState.status === 'playing') {
      clearAudioFade();
      audioRef.current.volume = 1;
      audioRef.current.muted = isMusicMuted;
      if (audioRef.current.paused) {
        audioRef.current.play().catch((err) => {
          console.warn('[TitoliDiCoda] Autoplay audio:', err);
        });
      }
    } else if (playState.status === 'paused') {
      clearAudioFade();
      audioRef.current.pause();
    } else if (playState.status === 'idle') {
      stopAudio();
    } else if (playState.status === 'ended') {
      fadeOutEndingAudio();
    }
  }, [playState.status, canPlayAudio, isMusicMuted, clearAudioFade, stopAudio, fadeOutEndingAudio]);

  // Loop 60fps basato su wall-clock timestamp: sincronizzazione perfetta su tutte le finestre
  useEffect(() => {
    if (playState.status === 'idle') {
      setElapsedSec(0);
      return;
    }
    if (playState.status === 'paused') {
      setElapsedSec(Math.min(totalDurationSec, Math.max(0, playState.offsetSec)));
      return;
    }
    if (playState.status === 'ended') {
      setElapsedSec(totalDurationSec);
      return;
    }

    let rafId = 0;
    const tick = () => {
      const nowElapsed = playState.offsetSec + Math.max(0, (Date.now() - playState.startedAtMs) / 1000);
      if (nowElapsed >= totalDurationSec) {
        setElapsedSec(totalDurationSec);
        if (isPresenterMode && interactive) {
          setPlayState({
            status: 'ended',
            startedAtMs: Date.now(),
            offsetSec: totalDurationSec,
          });
        }
        return;
      }
      setElapsedSec(nowElapsed);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playState, totalDurationSec, isPresenterMode, interactive, setPlayState]);

  const handlePlay = useCallback(() => {
    if (playState.status === 'ended') {
      if (audioRef.current) {
        try {
          audioRef.current.currentTime = 0;
        } catch {}
      }
      setPlayState({
        status: 'playing',
        startedAtMs: Date.now(),
        offsetSec: 0,
      });
      return;
    }
    setPlayState({
      status: 'playing',
      startedAtMs: Date.now(),
      offsetSec: playState.status === 'paused' ? playState.offsetSec : 0,
    });
  }, [playState, setPlayState]);

  const handlePause = useCallback(() => {
    if (playState.status !== 'playing') return;
    const current = Math.min(
      totalDurationSec,
      playState.offsetSec + Math.max(0, (Date.now() - playState.startedAtMs) / 1000)
    );
    setPlayState({
      status: 'paused',
      startedAtMs: Date.now(),
      offsetSec: current,
    });
  }, [playState, totalDurationSec, setPlayState]);

  const handleTogglePlay = useCallback(() => {
    if (playState.status === 'playing') {
      handlePause();
    } else {
      handlePlay();
    }
  }, [playState.status, handlePause, handlePlay]);

  const handleRestart = useCallback(() => {
    if (audioRef.current) {
      try {
        audioRef.current.currentTime = 0;
      } catch {}
    }
    setPlayState({
      status: 'playing',
      startedAtMs: Date.now(),
      offsetSec: 0,
    });
  }, [setPlayState]);

  const handleResetIdle = useCallback(() => {
    stopAudio();
    setPlayState(INITIAL_PLAY_STATE);
  }, [stopAudio, setPlayState]);

  const handleSeekRatio = useCallback(
    (ratio: number) => {
      const clamped = Math.max(0, Math.min(1, ratio));
      const targetSec = clamped * totalDurationSec;
      const nextStatus: CreditsPlayState['status'] =
        clamped >= 0.999 ? 'ended' : playState.status === 'playing' ? 'playing' : 'paused';
      setPlayState({
        status: nextStatus,
        startedAtMs: Date.now(),
        offsetSec: targetSec,
      });
    },
    [totalDurationSec, playState.status, setPlayState]
  );

  // Scorciatoie da tastiera (solo Relatore / interattivo)
  useEffect(() => {
    if (!interactive || !isPresenterMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA' ||
        document.activeElement?.tagName === 'SELECT'
      ) {
        return;
      }
      if (e.key === ' ' || e.key === 'Enter' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key.toLowerCase() === 'r' || e.key === '0') {
        e.preventDefault();
        handleRestart();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setIsMusicMuted((prev) => !prev);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleResetIdle();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [interactive, isPresenterMode, handleTogglePlay, handleRestart, handleResetIdle]);

  const handleMouseMove = () => {
    setShowControls(true);
    if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
    hideControlsTimerRef.current = setTimeout(() => {
      if (playState.status === 'playing') {
        setShowControls(false);
      }
    }, 2500);
  };

  useEffect(() => {
    return () => {
      if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
    };
  }, []);

  const progress = totalDurationSec > 0 ? Math.max(0, Math.min(1, elapsedSec / totalDurationSec)) : 0;
  // In modalità thumbnail/revealAll mostra il titolo centrato fermo; altrimenti calcola translateY cinematografico
  const translateY = revealAll
    ? 140
    : playState.status === 'idle'
    ? STAGE_HEIGHT + 60
    : STAGE_HEIGHT - progress * totalDistancePx;

  const formatTime = (sec: number) => {
    const safe = Math.max(0, Math.floor(sec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div
      onMouseMove={isPresenterMode ? handleMouseMove : undefined}
      className="relative w-[1920px] h-[1080px] bg-black text-white overflow-hidden select-none font-sans"
    >
      {/* Sfondo: nero cinematografico puro oppure immagine personalizzata con velo scuro */}
      {bgUrl ? (
        <>
          <img
            src={bgUrl}
            alt="Sfondo Titoli di Coda"
            className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
          />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{ backgroundColor: `rgba(0, 0, 0, ${oscuramento / 100})` }}
          />
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(0,0,0,0.12) 0%, rgba(0,0,0,0.72) 100%)',
            }}
          />
        </>
      ) : (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse at 50% 45%, rgba(251,191,36,0.06) 0%, rgba(0,0,0,1) 68%)',
          }}
        />
      )}

      {/* Maschera sfumata top/bottom in stile cinema per entrata/uscita fluida del testo */}
      <div
        className="absolute inset-0 overflow-hidden"
        style={{
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.9) 11%, black 18%, black 82%, rgba(0,0,0,0.9) 89%, transparent 100%)',
          maskImage:
            'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.9) 11%, black 18%, black 82%, rgba(0,0,0,0.9) 89%, transparent 100%)',
        }}
      >
        <div
          ref={contentRef}
          className="w-full flex flex-col items-center text-center px-24 will-change-transform"
          style={{
            transform: `translate3d(0, ${translateY}px, 0)`,
          }}
        >
          {/* Intestazione Cinematografica */}
          <div className="flex flex-col items-center mb-24 max-w-5xl">
            <div className="w-28 h-[3px] bg-gradient-to-r from-transparent via-amber-400 to-transparent mb-8 opacity-85" />
            <h1 className="text-8xl font-black uppercase tracking-[0.22em] text-transparent bg-clip-text bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 drop-shadow-[0_6px_30px_rgba(245,158,11,0.45)] leading-tight">
              {titolo}
            </h1>
            {sottotitolo && (
              <p className="mt-5 text-3xl font-bold uppercase tracking-[0.42em] text-white/80 drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]">
                {sottotitolo}
              </p>
            )}
            <div className="w-40 h-[2px] bg-gradient-to-r from-transparent via-amber-400/80 to-transparent mt-10" />
          </div>

          {/* Sezioni Collaboratori */}
          {validSections.length > 0 ? (
            <div className="flex flex-col items-center gap-20 w-full max-w-5xl">
              {validSections.map((sec) => (
                <div key={sec.id} className="flex flex-col items-center gap-5 w-full">
                  {sec.ruolo && (
                    <h2 className="text-2xl font-extrabold uppercase tracking-[0.34em] text-amber-300/95 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
                      {sec.ruolo}
                    </h2>
                  )}
                  {sec.nomi.length > 0 && (
                    <div className="flex flex-col items-center gap-3">
                      {sec.nomi.map((nome, idx) => (
                        <p
                          key={`${sec.id}_${idx}`}
                          className="text-5xl font-black tracking-wide text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.95)] leading-snug"
                        >
                          {nome}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-3xl font-semibold text-white/50 tracking-widest uppercase">
              Aggiungi i nomi dei collaboratori nel Setup (BOX 5 → Titoli di Coda)
            </div>
          )}

          {/* Card Conclusiva Finale (si ferma centrata al termine dello scorrimento) */}
          <div className="mt-36 mb-24 flex flex-col items-center justify-center min-h-[340px] max-w-5xl">
            <div className="w-32 h-[2px] bg-gradient-to-r from-transparent via-amber-400 to-transparent mb-10" />
            <p className="text-6xl font-black uppercase tracking-[0.14em] text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-white to-amber-200 drop-shadow-[0_6px_30px_rgba(251,191,36,0.4)] leading-tight">
              {fraseFinale}
            </p>
            <div className="w-32 h-[2px] bg-gradient-to-r from-transparent via-amber-400 to-transparent mt-10" />
          </div>
        </div>
      </div>

      {/* Overlay iniziale pronto al via — SOLO Relatore, schermo pubblico resta pulito */}
      {isPresenterMode && interactive && playState.status === 'idle' && (
        <div
          onClick={handlePlay}
          className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/40 backdrop-blur-[1px] cursor-pointer"
        >
          <div className="flex flex-col items-center gap-6 p-12 rounded-3xl bg-black/75 border-2 border-amber-400/50 shadow-[0_0_80px_rgba(245,158,11,0.3)] hover:border-amber-300 transition-all group">
            <div className="w-28 h-28 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-black flex items-center justify-center pl-2 text-5xl shadow-[0_0_50px_rgba(245,158,11,0.65)] group-hover:scale-110 active:scale-95 transition-transform">
              ▶
            </div>
            <div className="text-center space-y-2">
              <div className="text-3xl font-black uppercase tracking-[0.2em] text-amber-300">
                Avvia Titoli di Coda
              </div>
              <div className="text-lg text-white/70 font-medium">
                Premi <span className="px-2 py-0.5 rounded bg-white/15 text-white font-mono">Spazio</span> o clicca qui • Lo schermo pubblico è pronto ({bgUrl ? 'sfondo attivo' : 'nero pulito'})
              </div>
              <div className="text-sm text-white/45 font-mono">
                {validSections.length} sezioni • Durata ~{formatTime(totalDurationSec)} • Velocità {velocita}
                {audioUrl ? ' • 🎵 Musica pronta' : ''}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Barra Controlli Flottante — SOLO Relatore, mai visibile al pubblico */}
      {isPresenterMode && interactive && (
        <div
          className={`absolute bottom-6 left-12 right-12 z-40 bg-[#18181b]/90 border border-white/15 rounded-2xl p-4 shadow-2xl backdrop-blur-md flex flex-col gap-2.5 transition-all duration-300 ${
            showControls || playState.status !== 'playing'
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-4 pointer-events-none'
          }`}
        >
          {/* Barra di progresso cliccabile */}
          <div
            className="w-full h-2.5 bg-white/20 rounded-full cursor-pointer relative overflow-hidden"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = (e.clientX - rect.left) / rect.width;
              handleSeekRatio(ratio);
            }}
          >
            <div
              className="h-full bg-gradient-to-r from-amber-400 to-orange-500 rounded-full transition-[width] duration-75"
              style={{ width: `${progress * 100}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="px-4 h-10 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-black text-sm uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer active:scale-95"
                title={playState.status === 'playing' ? 'Pausa (Spazio)' : 'Avvia (Spazio)'}
              >
                <span>{playState.status === 'playing' ? '⏸' : '▶'}</span>
                <span>
                  {playState.status === 'playing'
                    ? 'Pausa'
                    : playState.status === 'ended'
                    ? 'Riproduci di nuovo'
                    : 'Avvia'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleRestart}
                className="px-3 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white/85 flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                title="Ricomincia da capo (R)"
              >
                <span>⏪</span>
                <span>Ricomincia</span>
              </button>

              <button
                type="button"
                onClick={handleResetIdle}
                className="px-3 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white/75 flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                title="Torna a schermo nero iniziale (Esc)"
              >
                <span>⬛</span>
                <span>Schermo Vuoto</span>
              </button>

              {audioUrl && (
                <button
                  type="button"
                  onClick={() => setIsMusicMuted((prev) => !prev)}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm transition-all cursor-pointer ${
                    isMusicMuted
                      ? 'bg-red-500/25 border border-red-400/50 text-red-200'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                  title={isMusicMuted ? 'Riattiva musica (M)' : 'Silenzia musica (M)'}
                >
                  {isMusicMuted ? '🔇' : '🔊'}
                </button>
              )}

              <span className="text-xs font-mono font-bold text-white/70 ml-1">
                {formatTime(elapsedSec)} / {formatTime(totalDurationSec)}
              </span>
            </div>

            <div className="text-right">
              <div className="text-xs font-black uppercase text-amber-400 tracking-wider">
                🎬 Titoli di Coda ({velocita})
              </div>
              <div className="text-[10px] text-white/50">
                Spazio: Play/Pausa • R: Ricomincia • Esc: Reset • Controlli nascosti al pubblico
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
